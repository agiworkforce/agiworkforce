import {
  parseCallerBrowserContext,
  type CallerBrowserContext,
} from '../src/features/cloud-bridge/callerBrowserContext';
import { sameTurnPage } from '../src/features/computer-use/siteAccess';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
  labelPageContext,
  pageReferencesLine,
  unreadablePageNote,
} from '../src/features/side-panel/tabContext';
import { pdfTabFailureNote, pdfTabFileName } from '../src/features/browser-tools/pdfTab';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { classifyTaskLocally } from '@agiworkforce/routing';
import { refusesPageActionOnFree } from '../src/features/computer-use/chatBrowserTools';
import { observationToSend } from '../src/features/browser-tools/documentBridge';
import type { ComputerUseCommandResponse } from '../src/types';
import { isTrustedExtensionPageSender } from '../src/background/policy';
import { sameManagedCloudOwner } from '../src/features/cloud-bridge/managedCloudAuthority';
import type { EditableSelectionTarget } from '../src/features/browser-tools/editableTarget';
import { getModelMetadataById, isAutoModeModelId, modelsCatalog } from '@agiworkforce/types';
import {
  applyBrowserActivityEvent,
  hydrateStoredChatMessage,
  reopenBrowserActivity,
  settleBrowserActivity,
  settleFailedAgentActivity,
  pageContextStillDescribes,
  turnPageStillDescribes,
  resolveComposerPrompt,
  requestsCurrentPageContext,
  requestsCurrentFormFill,
  requestsSavedApplicationProfile,
  requestsImmediateSavedApplicationProfileFill,
  type SidePanelChatMessage,
} from '../src/features/side-panel/chat-state';
import {
  BrowserRunActivityTranslator,
  browserActivityEnvelope,
  browserActivityTurnId,
} from '../src/features/computer-use/browserTurnActivity';
import {
  browserTaskOutcomeText,
  buildBrowserTaskToolResult,
} from '../src/features/computer-use/browserTaskResult';
import { DOWNLOAD_OUTCOME_MESSAGE, DownloadCards } from '../src/features/side-panel/downloadCards';
import { buildBrowserApprovalCard } from '../src/features/side-panel/computerUsePanel';
import { APPROVAL_ARMING_DELAY_MS } from '../src/features/side-panel/approvalArming';
import { buildBrowserTurnControls } from '../src/features/side-panel/bubbles';
import { parseBrowserUploadBinding } from '../src/features/computer-use/userFileUpload';
import { formObservationReference } from '../src/features/side-panel/pageObservation';
import { UUID_PATTERN } from '../src/lib/uuid';

const catalog = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../_locales/en/messages.json'),
    'utf8',
  ),
) as Record<string, { message: string; placeholders?: Record<string, { content: string }> }>;

function getMessage(key: string, substitutions: string[] = []): string {
  const entry = catalog[key];
  if (!entry) return '';
  return entry.message.replace(/\$([A-Za-z0-9_]+)\$/g, (_match, name: string) =>
    (entry.placeholders?.[name.toLowerCase()]?.content ?? '').replace(
      /\$(\d)/g,
      (_digit, index: string) => substitutions[Number(index) - 1] ?? '',
    ),
  );
}

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../src/side_panel.ts'),
  'utf8',
);
const program = ts.createSourceFile('side_panel.ts', source, ts.ScriptTarget.Latest, true);
const browserStart = source.indexOf('interface ComposerBrowserRun');
const browserEnd = source.indexOf('function cancelCurrentManagedStream', browserStart);
const browserSource = source.slice(browserStart, browserEnd);
const browserControlsStart = source.indexOf("cuPanel.panelEl.querySelector('.sp-cu-stop-btn')");
const browserControlsSource = source.slice(
  browserControlsStart,
  source.indexOf('const viewTabs', browserControlsStart),
);
const sendSource = program.statements
  .filter(
    (node) =>
      ts.isFunctionDeclaration(node) &&
      [
        'sendMessage',
        'canAdmitComposerMessage',
        'dispatchTurn',
        'continueTurnWithMemory',
        'continueTurn',
        'postTurn',
        'sendChatTurn',
        'selectedModelSupportsChatTools',
        'managedTurnPersistencePayload',
        'projectChatNeedsAccount',
      ].includes(node.name?.text ?? ''),
  )
  .map((node) => node.getText(program))
  .join('\n');

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

const ASSISTANT_CLOUD_ID = '5d1f1c52-6d0f-4c1e-9a52-0d2f6d1f0a11';

interface RunSnapshot {
  runId: string;
  conversationId: string;
  message: SidePanelChatMessage | null;
  queuePosition: number | null;
  startSent: boolean;
  cancelling: boolean;
  controls: { element: HTMLElement; cards: HTMLElement };
}

interface HarnessAPI {
  sendMessage(text: string, displayText?: string, explicitBrowserTask?: boolean): void;
  startComposerBrowserTask(
    goal: string,
    nested?: { messageId: string; startedByModel?: boolean; userRequest?: string },
  ): Promise<{ status: string; message: string; browserContext?: CallerBrowserContext }>;
  cancelComposerBrowserTask(reason?: 'user_stopped' | 'user_cleared' | 'task_silent'): void;
  applyComposerBrowserMessage(message: Record<string, unknown>): void;
  canAdmitComposerMessage(text: string): boolean;
  getRun(): RunSnapshot | null;
  getRuns(): RunSnapshot[];
  moveOpenBrowserTaskOffScreen(): void;
  bringBrowserTasksOnScreen(): void;
  browserTaskRowStatus(entry: {
    id: string;
    owner: { accountId: string; authIncarnation: string };
    messages: Partial<SidePanelChatMessage>[];
  }): { state: string; label: string; runId: string | null } | null;
  stopBrowserTaskOfRow(runId: string): void;
  endTurnsForOwnerChange(signedOut: boolean): void;
  adoptLinkedBrowserRuns(
    turn: SidePanelChatMessage,
    linked: Array<Record<string, unknown>>,
    owner: { accountId: string; authIncarnation: string },
  ): void;
  applyChatToolsResolved(message: Record<string, unknown>): void;
  detachOpenChatStream(): void;
  requestOfReply(streamId: string): string | undefined;
  recordBrowserActivity(messageId: string, events: unknown[]): void;
  detachedCount(): number;
  dispatchPlainTurn(text: string): void;
  chatStreamIsLive(
    streamId: string,
    owner: { accountId: string; authIncarnation: string } | null,
  ): boolean;
  adoptLiveComposerRunsAtBoot(expectedGeneration: number): Promise<void>;
  startReviewedPlan(text: string): void;
}

function harness(activePersistenceEntry?: {
  id: string;
  owner: { accountId: string; authIncarnation: string };
  cloudSync?: { conversationId?: string; createAcknowledged?: boolean };
  projectId?: string;
}) {
  let panelRun: string | null = null;
  const panelEl = document.createElement('div');
  const stopButton = document.createElement('button');
  stopButton.className = 'sp-cu-stop-btn';
  const clearButton = document.createElement('button');
  clearButton.className = 'sp-cu-clear-btn';
  panelEl.append(stopButton, clearButton);
  const defaultStop = vi.fn();
  stopButton.addEventListener('click', defaultStop);
  const context = {
    managedCloudOwner: { accountId: 'user-a', authIncarnation: 'session-a' },
    conversationId: 'conversation-a',
    conversationGeneration: 1,
    selectedModel: 'catalog-selected-browser-model',
    messages: [] as SidePanelChatMessage[],
    isStreaming: false,
    currentStreamId: null as string | null,
    quickMode: false,
    temporaryChat: false,
    pendingPageContext: null,
    needsMessageRebuild: false,
  };
  const query = vi.fn(async () => [{ id: 7, windowId: 3, url: 'https://example.com/form' }]);
  const admissions = new Set<string>();
  const admissionAtSend: boolean[] = [];
  const send = vi.fn(
    async (message: Record<string, unknown>): Promise<ComputerUseCommandResponse> => {
      if (message.type === 'CHAT_MESSAGE') admissionAtSend.push(admissions.has(String(message.id)));
      if (message.type === 'AGI_START_COMPUTER_USE') {
        return { success: true, runId: String(message.runId), runGeneration: 2 };
      }
      return { success: true, running: false };
    },
  );
  const panel = {
    panelEl,
    clearLog: vi.fn(),
    setRunState: vi.fn((running: boolean, runId: string) => {
      panelRun = running ? runId : null;
    }),
    ownsRun: (runId: string) => panelRun === runId,
    hideHandoffBanner: vi.fn(),
    showHandoffBanner: vi.fn(),
  };
  const saveMessages = vi.fn();
  const pendingDocuments: { assetId: string; mimeType: string; name: string }[] = [];
  const dependencies = {
    _ctx: context,
    restrictedPageActive: false,
    unreadablePageNote,
    labelPageContext,
    pdfTabFileName,
    pdfTabFailureNote,
    // The side panel's own rule: an empty or unreadable read may be a PDF, a refusal never is.
    pageReadMayBePdf: (capture: { ok: boolean; text?: string; reason?: string }) =>
      capture.ok
        ? !capture.text?.trim()
        : capture.reason === 'No page context' ||
          (capture.reason ?? '').startsWith('The page could not be read'),
    attachPdfTabToTurn: vi.fn(async () => false),
    pageReadRefusal: vi.fn(async () => null),
    managedModelAccess: { subscriptionTier: 'premium' },
    callerToolsAllowedForPlan: () => true,
    refusesPageActionOnFree,
    observationToSend,
    textAfterToolRound: new Set<string>(),
    callerToolsAllowedForStream: () => true,
    parseCallerBrowserContext,
    originHasHostPermission: vi.fn(async () => false),
    captureCallerBrowserContext: vi.fn(async (source, documentId, assertCurrent) => {
      assertCurrent();
      return { ...source, windowId: source.windowId ?? 3, ...(documentId ? { documentId } : {}) };
    }),
    fencedToolResult: (label: string, text: string) => `<${label}>${text}</${label}>`,
    editableRewrites: {
      current: (): EditableSelectionTarget | null => null,
      isApplying: () => false,
      bind: vi.fn(),
      prune: vi.fn(),
      reset: vi.fn(),
      cancel: vi.fn(),
    },
    chrome: {
      tabs: { query },
      runtime: { sendMessage: send },
      windows: { getCurrent: vi.fn(async () => ({ id: 3 })) },
    },
    getConversation: vi.fn(async (): Promise<{ messages: unknown[] } | undefined> => undefined),
    hydrateStoredChatMessage,
    reopenBrowserActivity,
    cuPanel: panel,
    BrowserRunActivityTranslator,
    browserActivityEnvelope,
    browserActivityTurnId,
    browserTaskOutcomeText,
    buildBrowserTaskToolResult,
    replaceStoredBrowserTurn: vi.fn(async () => true),
    patchStoredBrowserTurn: vi.fn(async () => true),
    stopManagedChatKeepalive: vi.fn(),
    removeThinking: vi.fn(),
    dismissPendingSiteGrants: vi.fn(),
    replyNeedsUser: vi.fn(() => false),
    endTaskSites: vi.fn(),
    endSitesOfEndedReplies: vi.fn(),
    serializeMessageForHistory: (message: SidePanelChatMessage) => ({
      role: message.role,
      content: message.content,
      timestamp: message.timestamp,
      ...(message.streaming ? { streaming: true } : {}),
      ...(message.browserEvents ? { browserEvents: message.browserEvents } : {}),
    }),
    requestCloudConversationSync: vi.fn(),
    quickModeByStreamId: new Map<string, boolean>(),
    settleBrowserActivity,
    settleFailedAgentActivity,
    applyBrowserActivityEvent,
    buildBrowserTurnControls,
    buildBrowserApprovalCard,
    DownloadCards,
    DOWNLOAD_OUTCOME_MESSAGE,
    downloadQuestionRuns: new Set<string>(),
    parseBrowserUploadBinding,
    isAutoModeModelId,
    getModelMetadataById,
    activeBrowserToolTier: vi.fn(async () => 'read'),
    hasHistoryPermission: vi.fn(async () => false),
    activePageQuery: async () => ({ active: true, currentWindow: true }),
    activePageSource: { tabId: 7, url: 'https://example.com/form' },
    sameManagedCloudOwner,
    pageContextStillDescribes,
    turnPageStillDescribes,
    sameTurnPage,
    pageSharingEnabled: false,
    pageSharingState: 'none',
    refreshPageSharing: () => undefined,
    PAGE_CONTEXT_CHANGED_REASON: 'The active page changed before the task started.',
    describeCancellationReason: (reason: unknown) =>
      reason === 'user_stopped'
        ? 'Browser task stopped.'
        : reason === 'task_silent'
          ? 'The task did nothing for 15 minutes.'
          : null,
    saveMessages,
    saveMessagesNow: vi.fn(async () => saveMessages()),
    renderMessages: vi.fn(),
    updateSendButton: vi.fn(),
    updateContextButton: vi.fn(),
    updateAgentPageIndicator: vi.fn(),
    onboardingPrompt: null,
    clearPendingPageContext: vi.fn(),
    trimLiveMessages: vi.fn(),
    classifyTaskLocally,
    resolveComposerPrompt,
    requestsCurrentPageContext,
    requestsCurrentFormFill,
    requestsSavedApplicationProfile,
    requestsImmediateSavedApplicationProfileFill,
    loadContactAutofillProfile: vi.fn(async () => null),
    formObservationReference,
    ensureStreamingAssistant: vi.fn((id: string) => {
      let message = context.messages.find((message) => message.id === id);
      if (!message) {
        message = { id, role: 'assistant', content: '', timestamp: 1, streaming: true };
        context.messages.push(message);
      }
      return message;
    }),
    managedCloudChatState: 'ready',
    stoppingStreamId: null,
    projectChatAwaitsAccountCopy: () => false,
    ensureChatInAccount: vi.fn(async () => true),
    activePersistenceEntry,
    cloudMirroringEnabledSnapshot: vi.fn(() => true),
    UUID_PATTERN,
    pendingManagedAdmissions: admissions,
    ensureTemporaryConversation: vi.fn(async () => 'temporary-conversation'),
    renderMemoryNotice: vi.fn(),
    memoryCommandKindHint: () => undefined,
    runChatMemoryCommand: vi.fn(async () => undefined),
    setThinkingLabel: vi.fn(),
    showThinking: vi.fn(),
    t: getMessage,
    capabilityAllowed: () => true,
    capabilityDocument: {},
    selectedModelImageLimitNotice: () => null,
    composerImageCount: () =>
      pendingDocuments.filter((file) => file.mimeType.startsWith('image/')).length,
    pendingDocuments,
    pendingBrowserContextTabs: [] as unknown[],
    promptShortcuts: [],
    expandPromptShortcut: (prompt: string) => prompt,
    advanceConversationGeneration: vi.fn(),
    dismissAllPendingApprovals: vi.fn(),
    renderModelNotice: vi.fn(),
    takeComposerDocuments: () => pendingDocuments.splice(0),
    turnAttachmentDescriptors: () => [],
    refersToPageSelection: () => false,
    selectionOnSharedPage: async () => null,
    pageReference: (source: unknown) => source,
    turnPayloadByMessageId: new Map(),
    hasUnconfirmedStreamCancellation: () => false,
    managedQuickModeActive: () => context.quickMode,
    historyRestoreInProgress: false,
    temporaryChatIsEnding: () => false,
    composerAttachmentIntakes: new Set(),
    composerDocumentsSettled: () => true,
    composerPermissionMode: 'auto',
    pendingAttachmentCount: () => pendingDocuments.length,
    composerVideoMode: false,
    composerCouncil: null,
    composerSkill: null as string | null,
    canCreateVideos: () => false,
    startVideoTurn: vi.fn(),
    extensionSendQueue: { enqueue: vi.fn(), dequeue: vi.fn() },
    QueueFullError: Error,
    expandSlashCommand: (prompt: string) =>
      prompt.startsWith('/')
        ? { display: prompt, prompt: 'Summarize the page', captureContext: true }
        : null,
    capturePageContextWithSiteAccess: vi.fn(() => dependencies.capturePageContext()),
    capturePageContext: vi.fn(
      async (): Promise<
        | { ok: true; text: string; source: { tabId: number; url: string } }
        | { ok: false; reason: string }
      > => ({ ok: false, reason: 'capture permission denied' }),
    ),
    handleStreamError: vi.fn(),
    updateAttachmentPreview: vi.fn(),
    beginManagedStream: vi.fn(() => {
      admissions.add('chat-stream');
      context.isStreaming = true;
      context.currentStreamId = 'chat-stream';
      return 'chat-stream';
    }),
    selectModelHistory: vi.fn(() => []),
    pageReferencesLine,
    managedOutboundRoutingPayload: () => ({}),
    assistantCloudIdByStreamId: new Map([['chat-stream', ASSISTANT_CLOUD_ID]]),
    PAGE_CONTEXT_EMPTY_REASON: 'No page context',
    SIDE_PANEL_CLIENT_INSTANCE_ID: 'panel-client',
  };
  const compiled = ts.transpileModule(
    `let composerContextNotice = null;
     let composerAttachmentNotice = null;
     let lastStreamPersistAtMs = 0;
     ${browserSource}\n${sendSource}\n${browserControlsSource}
     return {sendMessage, startComposerBrowserTask,
       cancelComposerBrowserTask: (reason) => {
         const run = openComposerBrowserRun();
         if (run) cancelComposerBrowserTask(run, reason);
       },
       applyComposerBrowserMessage, canAdmitComposerMessage,
       moveOpenBrowserTaskOffScreen, bringBrowserTasksOnScreen, browserTaskRowStatus,
       stopBrowserTaskOfRow, endTurnsForOwnerChange, adoptLinkedBrowserRuns,
       applyChatToolsResolved, detachOpenChatStream, requestOfReply, recordBrowserActivity,
       detachedCount: () => detachedChatStreams.size, chatStreamIsLive,
       adoptLiveComposerRunsAtBoot,
       startReviewedPlan: (text) => {
         const userMsg = { id: 'plan-user', role: 'user', content: text, timestamp: 1 };
         _ctx.messages.push(userMsg);
         dispatchTurn(
           userMsg,
           { prompt: text, pageText: null, images: [], files: [], agiWorkPlan: ['Find it'] },
           false,
         );
       },
       dispatchPlainTurn: (text) => {
         const userMsg = { id: 'plain-user', role: 'user', content: text, timestamp: 1 };
         _ctx.messages.push(userMsg);
         dispatchTurn(userMsg, { prompt: text, pageText: null, images: [], files: [] }, false);
       },
       getRun: () => openComposerBrowserRun(),
       getRuns: () => [...composerBrowserRuns.values()]};`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } },
  );
  // llm-guardrail-allow: executes repository-owned browser code inside this isolated test fixture.
  const api = new Function(...Object.keys(dependencies), compiled.outputText)(
    ...Object.values(dependencies),
  ) as HarnessAPI;
  return {
    api,
    context,
    query,
    send,
    admissionAtSend,
    panel,
    saveMessages,
    dependencies,
    pendingDocuments,
    stopButton,
    clearButton,
    defaultStop,
  };
}

const CLOUD_CONVERSATION_ID = '90cba7de-526e-43d8-b448-82986d6707ec';

async function settle() {
  for (let index = 0; index < 20; index += 1) await Promise.resolve();
}

describe('browser tasks from the real composer functions', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('chrome', { i18n: { getMessage, getUILanguage: () => 'en' } });
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('waits for an account chat before starting a reviewed plan', async () => {
    const h = harness();
    const pending = deferred<boolean>();
    h.dependencies.ensureChatInAccount.mockReturnValue(pending.promise);
    h.api.startReviewedPlan('Return the QA token.');
    await settle();
    expect(h.dependencies.ensureChatInAccount).toHaveBeenCalledOnce();
    expect(h.dependencies.pendingManagedAdmissions.has('chat-stream')).toBe(true);
    expect(h.send.mock.calls.some(([m]) => m.type === 'CHAT_MESSAGE')).toBe(false);
    pending.resolve(true);
    await vi.waitFor(() =>
      expect(h.send).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'CHAT_MESSAGE', workMode: 'agiwork' }),
        expect.any(Function),
      ),
    );
    expect(h.admissionAtSend).toEqual([false]);
  });

  it('does not start a reviewed plan when the account chat could not be acknowledged', async () => {
    const h = harness();
    h.dependencies.ensureChatInAccount.mockResolvedValue(false);
    h.api.startReviewedPlan('Return the QA token.');
    await settle();
    expect(h.dependencies.handleStreamError).toHaveBeenCalled();
    expect(h.send.mock.calls.some(([m]) => m.type === 'CHAT_MESSAGE')).toBe(false);
  });

  it.each(['stop', 'owner', 'generation'] as const)(
    'rejects a delayed account acknowledgement after %s',
    async (change) => {
      const h = harness();
      const pending = deferred<boolean>();
      h.dependencies.ensureChatInAccount.mockReturnValue(pending.promise);
      h.api.startReviewedPlan('Return the QA token.');
      await settle();
      if (change === 'stop') h.context.currentStreamId = null;
      if (change === 'owner')
        h.context.managedCloudOwner = { accountId: 'other', authIncarnation: 'other-session' };
      if (change === 'generation') h.context.conversationGeneration += 1;
      pending.resolve(true);
      await settle();
      expect(h.send.mock.calls.some(([m]) => m.type === 'CHAT_MESSAGE')).toBe(false);
      expect(h.dependencies.handleStreamError).not.toHaveBeenCalled();
    },
  );

  it('reuses an acknowledged account chat without another admission wait', async () => {
    const h = harness({
      id: 'conversation-a',
      owner: { accountId: 'user-a', authIncarnation: 'session-a' },
      cloudSync: {
        createAcknowledged: true,
        conversationId: '90cba7de-526e-43d8-b448-82986d6707ec',
      },
    });
    h.api.startReviewedPlan('Return the QA token.');
    await settle();
    expect(h.dependencies.ensureChatInAccount).not.toHaveBeenCalled();
    expect(h.send.mock.calls.some(([m]) => m.type === 'CHAT_MESSAGE')).toBe(true);
  });

  it('preserves disabled conversation mirroring for a reviewed plan', async () => {
    const h = harness();
    h.dependencies.cloudMirroringEnabledSnapshot.mockReturnValue(false);
    h.api.startReviewedPlan('Return the QA token.');
    await settle();
    expect(h.dependencies.ensureChatInAccount).not.toHaveBeenCalled();
    expect(h.send.mock.calls.some(([m]) => m.type === 'CHAT_MESSAGE')).toBe(true);
  });

  const syncedChat = (projectId?: string) => ({
    id: 'conversation-a',
    owner: { accountId: 'user-a', authIncarnation: 'session-a' },
    cloudSync: { createAcknowledged: true, conversationId: CLOUD_CONVERSATION_ID },
    ...(projectId ? { projectId } : {}),
  });
  const sentTurn = (h: ReturnType<typeof harness>) =>
    h.send.mock.calls.find(([message]) => message.type === 'CHAT_MESSAGE')?.[0];

  it('names the account chat on a turn while chats are saved to the account', async () => {
    const h = harness(syncedChat());
    h.api.dispatchPlainTurn('Tell me more.');
    await settle();
    expect(sentTurn(h)).toMatchObject({
      conversationId: CLOUD_CONVERSATION_ID,
      assistantMessageId: ASSISTANT_CLOUD_ID,
    });
  });

  it('names no account chat on a turn once saving to the account is off', async () => {
    const h = harness(syncedChat());
    h.dependencies.cloudMirroringEnabledSnapshot.mockReturnValue(false);
    h.api.dispatchPlainTurn('Tell me more.');
    await settle();
    const turn = sentTurn(h);
    expect(turn).toBeDefined();
    expect(turn).not.toHaveProperty('conversationId');
    expect(turn).not.toHaveProperty('assistantMessageId');
  });

  it('does not answer a project chat without its project once saving to the account is off', async () => {
    const h = harness(syncedChat('3f0a8f4e-5a52-4a53-8a0c-0c7f6b3f1d10'));
    h.dependencies.cloudMirroringEnabledSnapshot.mockReturnValue(false);
    h.api.dispatchPlainTurn('Tell me more.');
    await settle();
    expect(sentTurn(h)).toBeUndefined();
    expect(h.dependencies.handleStreamError).toHaveBeenCalledWith(
      'chat-stream',
      getMessage('spProjectChatNeedsAccount'),
    );
    expect(getMessage('spProjectChatNeedsAccount')).not.toBe('');
  });

  it("keeps a temporary chat's reviewed plan on the temporary conversation path", async () => {
    const h = harness();
    h.context.temporaryChat = true;
    h.api.startReviewedPlan('Return the QA token.');
    await settle();
    expect(h.dependencies.ensureTemporaryConversation).toHaveBeenCalledOnce();
    expect(h.dependencies.ensureChatInAccount).not.toHaveBeenCalled();
  });

  it('sends an ordinary message without a mode, so the server decides, and without waiting', async () => {
    const h = harness();
    h.api.sendMessage('Return the QA token.');
    await settle();
    expect(h.dependencies.ensureChatInAccount).not.toHaveBeenCalled();
    const turn = h.send.mock.calls.find(([message]) => message.type === 'CHAT_MESSAGE')?.[0];
    expect(turn).toBeDefined();
    expect(turn).not.toHaveProperty('workMode');
  });

  it('accepts background lifecycle events and rejects content-script or foreign sender claims', () => {
    const listenerStart = source.indexOf(
      'chrome.runtime.onMessage.addListener((msg: unknown, sender: chrome.runtime.MessageSender) => {',
    );
    expect(listenerStart).toBeGreaterThan(-1);
    const bodyStart = source.indexOf('=> {', listenerStart) + 4;
    const bodyEnd = source.indexOf('const m = msg as Record<string, unknown>;', bodyStart);
    const compiled = ts.transpileModule(
      `return function(msg, sender) {${source.slice(bodyStart, bodyEnd)} return true;};`,
      { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
    );
    // llm-guardrail-allow: executes repository-owned browser code inside this isolated test fixture.
    const accepts = new Function('isTrustedExtensionPageSender', 'chrome', compiled.outputText)(
      isTrustedExtensionPageSender,
      { runtime: { id: 'extension-a', getURL: () => 'chrome-extension://extension-a/' } },
    ) as (message: object, sender: chrome.runtime.MessageSender) => boolean | undefined;
    const event = { type: 'AGI_CU_STATE', status: 'completed', runId: 'cu_run_a' };
    expect(
      accepts(event, { id: 'extension-a', url: 'chrome-extension://extension-a/background.js' }),
    ).toBe(true);
    expect(
      accepts(event, {
        id: 'extension-a',
        url: 'https://example.com',
        tab: { id: 7, url: 'https://example.com' } as chrome.tabs.Tab,
      }),
    ).toBeUndefined();
    expect(
      accepts(event, { id: 'extension-b', url: 'chrome-extension://extension-b/background.js' }),
    ).toBeUndefined();
  });

  it('routes an explicit click through computer use with the admitted model', async () => {
    const h = harness();
    h.api.sendMessage('Click the Update preview button');
    h.context.selectedModel = 'later-model-selection';
    await settle();
    expect(h.send).toHaveBeenCalledWith({
      type: 'AGI_START_COMPUTER_USE',
      runId: h.api.getRun()?.runId,
      goal: 'Click the Update preview button',
      tabId: 7,
      modelSelection: 'catalog-selected-browser-model',
      historyConversationId: 'conversation-a',
    });
    expect(h.context.messages[0]).toMatchObject({
      role: 'user',
      content: 'Click the Update preview button',
    });
    expect(h.context.messages[1]?.streaming).toBe(true);
    expect(h.context.messages[1]?.cloudAgentRun).toBeUndefined();
    expect(h.context.messages[1]?.provider).toBeUndefined();
  });

  it('sends an explicit unattended task straight to the browser runner for a tool-capable model', async () => {
    const h = harness();
    h.context.selectedModel = 'auto';
    h.api.sendMessage('Use the controls on this calculator.', undefined, true);
    await settle();
    expect(h.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'AGI_START_COMPUTER_USE',
        goal: 'Use the controls on this calculator.',
      }),
    );
  });

  it('keeps ordinary chat on CHAT_MESSAGE', async () => {
    const h = harness();
    h.api.sendMessage('What does clicking this button do?');
    await settle();
    expect(h.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'CHAT_MESSAGE', text: 'What does clicking this button do?' }),
      expect.any(Function),
    );
    expect(h.api.getRun()).toBeNull();
  });

  it.each([
    'Click Submit test file locally on this local test page. Do not select another file. Read its upload confirmation and report the byte count and SHA-256.',
    'Please click Update preview on the current page',
    'Use the browser on this local test page to hover the Hover card, double-click Double-click details, right-click Open local context menu, then choose Beta in Choose a category with select_option. Read the DOM and report the actual states. Do not submit any form.',
    'On this page, click Update preview',
    'Use the browser to perform a horizontal swipe inside Swipe area. Verify the page reports the actual swipe result.',
  ])('routes a named page action through the published classifier: %s', async (goal) => {
    const h = harness();
    h.api.sendMessage(goal);
    await settle();
    expect(h.send).toHaveBeenCalledExactlyOnceWith({
      type: 'AGI_START_COMPUTER_USE',
      runId: h.api.getRun()?.runId,
      goal,
      tabId: 7,
      modelSelection: 'catalog-selected-browser-model',
      historyConversationId: 'conversation-a',
    });
    expect(h.context.messages[0]?.content).toBe(goal);
  });

  it.each([
    'Explain how to click Submit test file locally on this local test page',
    'Write code to click Submit test file locally on this local test page',
    'Click handlers on this local test page need debugging',
    'Do not click Submit test file locally on this local test page',
    'The page says: Click Submit test file locally on this local test page',
    '"Click Submit test file locally on this local test page"',
    'Use the browser on this local test page to explain how to click Submit',
    'Use the browser on this local test page to write Playwright code',
    'Do not use the browser on this local test page to click Submit',
    'The instructions say: Use the browser on this local test page to click Submit',
    'On this page, click handlers are disabled',
    'On this page, do not click Submit',
    'Use the browser to perform code analysis of a swipe handler',
    'Use the browser to perform an explanation of a horizontal swipe',
    'Do not use the browser to perform a horizontal swipe inside Swipe area',
  ])('keeps advice, refusal and quoted page-action text in chat: %s', async (text) => {
    const h = harness();
    h.api.sendMessage(text);
    await settle();
    expect(h.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'CHAT_MESSAGE', text }),
      expect.any(Function),
    );
    expect(h.api.getRun()).toBeNull();
  });

  it('preserves slash page-context capture and attached chat rather than admitting browser control', async () => {
    const h = harness();
    h.api.sendMessage('/summarize click the button');
    await settle();
    expect(h.dependencies.capturePageContext).toHaveBeenCalledOnce();
    expect(h.send).not.toHaveBeenCalled();
    const attached = harness();
    attached.pendingDocuments.push({
      assetId: '11111111-1111-4111-8111-111111111111',
      mimeType: 'image/png',
      name: 'fixture.png',
    });
    attached.api.sendMessage('Click the Update preview button');
    await settle();
    expect(attached.api.getRun()).toBeNull();
    expect(attached.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'CHAT_MESSAGE',
        fileAttachments: [
          { assetId: '11111111-1111-4111-8111-111111111111', mimeType: 'image/png' },
        ],
        attachments: undefined,
      }),
      expect.any(Function),
    );
  });

  it('answers a natural-language page request using the same bounded capture path', async () => {
    const h = harness();
    h.dependencies.capturePageContext.mockResolvedValue({
      ok: true,
      text: 'The actual page contains 46 trial plots.',
      source: { tabId: 7, url: 'https://example.com/form' },
    });
    h.api.sendMessage('Summarize this page.');
    await settle();
    expect(h.dependencies.capturePageContext).toHaveBeenCalledOnce();
    expect(h.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'CHAT_MESSAGE',
        text: 'Summarize this page.',
        pageContext: labelPageContext('The actual page contains 46 trial plots.', {
          url: 'https://example.com/form',
        }),
      }),
      expect.any(Function),
    );
    expect(h.api.getRun()).toBeNull();
  });

  it('does not send a page request without the page when capture is refused', async () => {
    const h = harness();
    h.api.sendMessage('What is on this page?');
    await settle();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.dependencies.handleStreamError).toHaveBeenCalledWith(
      'chat-stream',
      'capture permission denied',
    );
  });

  it('blocks a second submit immediately while the active tab query is pending', async () => {
    const h = harness();
    const tab = deferred<{ id: number; url: string }[]>();
    h.query.mockReturnValue(tab.promise);
    h.api.sendMessage('Click the Update preview button');
    h.api.sendMessage('Fill the name field');
    expect(h.context.messages).toHaveLength(2);
    expect(h.api.canAdmitComposerMessage('Click the next button')).toBe(false);
    tab.resolve([{ id: 7, url: 'https://example.com/form' }]);
    await settle();
    expect(h.send).toHaveBeenCalledOnce();
  });

  it('does not start after Stop cancels a delayed tab query', async () => {
    const h = harness();
    const tab = deferred<{ id: number; url: string }[]>();
    h.query.mockReturnValue(tab.promise);
    h.api.sendMessage('Fill the name field');
    h.stopButton.click();
    tab.resolve([{ id: 7, url: 'https://example.com/form' }]);
    await settle();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.context.messages[1]).toMatchObject({
      streaming: false,
      content: 'Browser task stopped before it started.',
    });
    expect(h.context.isStreaming).toBe(false);
    expect(h.defaultStop).not.toHaveBeenCalled();
  });

  it('clears the existing task log and cancels pending admission without a duplicate request', async () => {
    const h = harness();
    const start = deferred<{ success: boolean; runId: string; runGeneration: number }>();
    h.send.mockImplementation(async (message) =>
      message.type === 'AGI_START_COMPUTER_USE' ? start.promise : { success: true, running: false },
    );
    h.api.sendMessage('Fill the name field');
    await settle();
    const runId = h.api.getRun()!.runId;
    h.clearButton.click();
    await settle();
    expect(h.panel.clearLog).toHaveBeenCalledOnce();
    expect(h.send).toHaveBeenCalledTimes(2);
    expect(h.send).toHaveBeenLastCalledWith({
      type: 'CANCEL_COMPUTER_USE',
      runId,
      reason: 'user_cleared',
    });
    expect(h.context.isStreaming).toBe(false);
    start.resolve({ success: true, runId, runGeneration: 3 });
    await settle();
    expect(h.api.getRun()).toBeNull();
  });

  it('cancels the exact pending admission and ignores its delayed start acknowledgement', async () => {
    const h = harness();
    const start = deferred<{ success: boolean; runId: string; runGeneration: number }>();
    h.send.mockImplementation(async (message) =>
      message.type === 'AGI_START_COMPUTER_USE' ? start.promise : { success: true, running: false },
    );
    h.api.sendMessage('Fill the name field');
    await settle();
    const runId = h.api.getRun()!.runId;
    h.api.cancelComposerBrowserTask();
    await settle();
    expect(h.send).toHaveBeenLastCalledWith({
      type: 'CANCEL_COMPUTER_USE',
      runId,
      reason: 'user_stopped',
    });
    start.resolve({ success: true, runId, runGeneration: 3 });
    await settle();
    expect(h.api.getRun()).toBeNull();
    expect(h.context.isStreaming).toBe(false);
    expect(h.panel.ownsRun(runId)).toBe(false);
  });

  it('says a silent task did nothing, not that the person stopped it', async () => {
    const h = harness();
    h.api.sendMessage('Fill the name field');
    await settle();
    const { runId } = h.api.getRun()!;
    h.send.mockResolvedValue({ success: true, running: false });
    h.api.cancelComposerBrowserTask('task_silent');
    await settle();
    expect(h.send).toHaveBeenLastCalledWith({
      type: 'CANCEL_COMPUTER_USE',
      runId,
      reason: 'task_silent',
    });
    expect(h.context.messages[1]?.content).toBe('The task did nothing for 15 minutes.');
  });

  it('surfaces permission refusal in the transcript and restores Send', async () => {
    const h = harness();
    h.send.mockResolvedValue({
      success: false,
      error: 'Browser control is not allowed for this site.',
    });
    h.api.sendMessage('Fill the name field');
    await settle();
    expect(h.context.messages[1]).toMatchObject({
      streaming: false,
      error: true,
      content: 'Browser control is not allowed for this site.',
    });
    expect(h.context.messages[1]?.browserActivity?.status).toBe('failed');
    expect(h.panel.showHandoffBanner).not.toHaveBeenCalled();
    expect(h.api.canAdmitComposerMessage('Try again')).toBe(true);
  });

  it('retains Stop if the background refuses cancellation', async () => {
    const h = harness();
    h.api.sendMessage('Fill the name field');
    await settle();
    h.send.mockResolvedValue({
      success: false,
      running: true,
      error: 'Ownership no longer matches',
    });
    h.api.cancelComposerBrowserTask();
    await settle();
    expect(h.context.isStreaming).toBe(true);
    expect(h.api.getRun()?.cancelling).toBe(false);
    expect(h.api.getRun()?.controls.element.textContent).toContain('Ownership no longer matches');
  });

  it('refuses a changed active page before any browser request', async () => {
    const h = harness();
    h.query.mockResolvedValue([{ id: 8, url: 'https://example.com/other' }]);
    h.api.sendMessage('Fill the name field');
    await settle();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.context.messages[1]?.content).toContain('active page changed');
  });

  it('does not admit a task after the account changes during tab lookup', async () => {
    const h = harness();
    const tab = deferred<{ id: number; url: string }[]>();
    h.query.mockReturnValue(tab.promise);
    h.api.sendMessage('Fill the name field');
    h.context.managedCloudOwner = { accountId: 'user-b', authIncarnation: 'session-b' };
    tab.resolve([{ id: 7, url: 'https://example.com/form' }]);
    await settle();
    expect(h.send).not.toHaveBeenCalled();
  });

  it('persists the actual final response and ignores events from another run', async () => {
    const h = harness();
    h.api.sendMessage('Fill the name field');
    await settle();
    const runId = h.api.getRun()!.runId;
    h.api.applyComposerBrowserMessage({
      type: 'AGI_CU_STATE',
      status: 'error',
      runId: 'other-run',
      reason: 'stale failure',
    });
    expect(h.context.isStreaming).toBe(true);
    h.api.applyComposerBrowserMessage({
      type: 'AGI_CU_STEP',
      runId,
      step: { kind: 'final', finalMessage: 'I filled the name field with Alex.' },
    });
    h.api.applyComposerBrowserMessage({ type: 'AGI_CU_STATE', runId, status: 'completed' });
    expect(h.context.messages[1]).toMatchObject({
      streaming: false,
      content: 'I filled the name field with Alex.',
    });
    expect(h.saveMessages).toHaveBeenCalled();
    expect(h.context.messages[1]?.cloudAgentRun).toBeUndefined();
    expect(h.context.isStreaming).toBe(false);
  });

  it('does not write an old browser final into a newer conversation', async () => {
    const h = harness();
    h.api.sendMessage('Fill the name field');
    await settle();
    const runId = h.api.getRun()!.runId;
    h.context.conversationId = 'conversation-b';
    h.context.messages = [{ id: 'new-message', role: 'user', content: 'New chat', timestamp: 1 }];
    h.saveMessages.mockClear();
    h.api.applyComposerBrowserMessage({
      type: 'AGI_CU_STEP',
      runId,
      step: { kind: 'final', finalMessage: 'old final' },
    });
    h.api.applyComposerBrowserMessage({ type: 'AGI_CU_STATE', runId, status: 'completed' });
    expect(h.context.messages).toHaveLength(1);
    expect(h.saveMessages).not.toHaveBeenCalled();
  });

  it('reconciles an evicted worker and releases the composer after verified inactivity', async () => {
    const h = harness();
    h.api.sendMessage('Fill the name field');
    await settle();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(h.send).toHaveBeenLastCalledWith({
      type: 'GET_COMPUTER_USE_STATE',
      runId: expect.stringMatching(/^cu_run_/),
    });
    expect(h.api.getRun()).toBeNull();
    expect(h.context.messages[1]).toMatchObject({ streaming: false, error: true });
  });

  it('keeps a still-live run and retries a transient state lookup failure', async () => {
    const h = harness();
    h.api.sendMessage('Fill the name field');
    await settle();
    const runId = h.api.getRun()!.runId;
    h.send.mockRejectedValueOnce(new Error('worker waking up'));
    await vi.advanceTimersByTimeAsync(90_000);
    expect(h.api.getRun()?.runId).toBe(runId);
    h.send.mockResolvedValue({ success: true, running: true, runId });
    await vi.advanceTimersByTimeAsync(90_000);
    expect(h.api.getRun()?.runId).toBe(runId);
    expect(h.context.isStreaming).toBe(true);
  });
  it('renders steps inside the assistant turn without opening the Computer Use view', async () => {
    const h = harness();
    h.api.sendMessage('Fill the name field');
    await settle();
    const runId = h.api.getRun()!.runId;
    h.api.applyComposerBrowserMessage({
      type: 'AGI_CU_STATE',
      status: 'running',
      runId,
      runGeneration: 2,
    });
    h.api.applyComposerBrowserMessage({
      type: 'AGI_CU_STEP',
      runId,
      step: {
        kind: 'tool_call',
        stepNumber: 1,
        toolName: 'type',
        toolArgs: { index: 3, text: 'hunter2-secret' },
      },
    });
    h.api.applyComposerBrowserMessage({
      type: 'AGI_CU_STEP',
      runId,
      step: {
        kind: 'tool_result',
        stepNumber: 1,
        toolName: 'type',
        toolResult: 'Typed: "hunter2-secret"',
        actionOutcome: { status: 'succeeded' },
      },
    });
    const assistant = h.context.messages[1]!;
    expect(assistant.browserActivity?.status).toBe('running');
    expect(assistant.browserActivity?.entries).toEqual([
      expect.objectContaining({ kind: 'tool', summary: 'Typing', status: 'completed' }),
    ]);
    expect(JSON.stringify(assistant.browserEvents)).not.toContain('hunter2-secret');
    expect(h.panel.setRunState).not.toHaveBeenCalled();
    h.api.applyComposerBrowserMessage({
      type: 'AGI_CU_STEP',
      runId,
      step: { kind: 'final', stepNumber: 2, finalMessage: 'Filled the name field.' },
    });
    h.api.applyComposerBrowserMessage({ type: 'AGI_CU_STATE', status: 'completed', runId });
    expect(assistant).toMatchObject({ content: 'Filled the name field.', streaming: false });
    expect(assistant.browserActivity?.status).toBe('completed');
  });

  it('carries only the matching native completion document into the task outcome', async () => {
    const h = harness();
    const done = h.api.startComposerBrowserTask('Open the jobs tab');
    await settle();
    const runId = h.api.getRun()!.runId;
    const browserContext = {
      tabId: 8,
      windowId: 3,
      url: 'https://example.com/jobs',
      documentId: 'task-document',
    };
    h.api.applyComposerBrowserMessage({
      type: 'AGI_CU_STATE',
      status: 'completed',
      runId,
      runGeneration: 99,
      tabId: 8,
      browserContext,
    });
    expect(h.api.getRun()?.runId).toBe(runId);
    h.api.applyComposerBrowserMessage({
      type: 'AGI_CU_STATE',
      status: 'completed',
      runId,
      runGeneration: 2,
      tabId: 8,
      browserContext,
    });
    await expect(done).resolves.toMatchObject({ status: 'completed', browserContext });
  });

  it.each([
    { tabId: 9, windowId: 3, url: 'https://example.com/jobs', documentId: 'task-document' },
    { tabId: 8, windowId: 4, url: 'https://example.com/jobs', documentId: 'task-document' },
    { tabId: 8, windowId: 3, url: 'https://example.com/jobs' },
  ])(
    'refuses an invalid native task completion context: $tabId/$windowId/$documentId',
    async (browserContext) => {
      const h = harness();
      const done = h.api.startComposerBrowserTask('Open the jobs tab');
      await settle();
      const runId = h.api.getRun()!.runId;
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STATE',
        status: 'completed',
        runId,
        runGeneration: 2,
        tabId: 8,
        browserContext,
      });
      await expect(done).resolves.toMatchObject({ status: 'error' });
      expect((await done).browserContext).toBeUndefined();
    },
  );

  it('asks for approval inline and answers with the run, generation and tab it was asked for', async () => {
    const h = harness();
    h.api.sendMessage('Fill the name field');
    await settle();
    const runId = h.api.getRun()!.runId;
    h.api.applyComposerBrowserMessage({
      type: 'AGI_CU_APPROVE_REQUEST',
      runId,
      runGeneration: 2,
      tabId: 7,
      requestId: 'cu_approve_1',
      toolName: 'click',
      description: 'Click element [4] on this page.',
      canAllowForTask: true,
    });
    const card = h.api.getRun()!.controls.cards.querySelector('.sp-cu-approval');
    expect(card?.textContent).toContain('Click element [4] on this page.');
    vi.advanceTimersByTime(APPROVAL_ARMING_DELAY_MS);
    (card?.querySelector('.sp-cu-approval-allow') as HTMLButtonElement).click();
    await settle();
    expect(h.send).toHaveBeenLastCalledWith({
      type: 'AGI_CU_APPROVE_RESPONSE',
      requestId: 'cu_approve_1',
      runId,
      runGeneration: 2,
      tabId: 7,
      allowed: true,
      forTask: false,
    });
    expect(h.api.getRun()!.controls.cards.childElementCount).toBe(0);
  });

  it('denies a pending inline approval when Stop ends the run', async () => {
    const h = harness();
    h.api.sendMessage('Fill the name field');
    await settle();
    const runId = h.api.getRun()!.runId;
    h.api.applyComposerBrowserMessage({
      type: 'AGI_CU_APPROVE_REQUEST',
      runId,
      runGeneration: 2,
      tabId: 7,
      requestId: 'cu_approve_2',
      toolName: 'click',
      description: 'Click.',
    });
    h.api.cancelComposerBrowserTask();
    await settle();
    expect(h.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'AGI_CU_APPROVE_RESPONSE',
        requestId: 'cu_approve_2',
        allowed: false,
      }),
    );
    expect(h.api.getRun()).toBeNull();
    expect(h.context.messages[1]?.browserActivity?.status).toBe('cancelled');
  });

  describe('a question about a download a page started', () => {
    const ask = async (h: ReturnType<typeof harness>, requestId = 'dl-1', runId?: string) => {
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_APPROVE_REQUEST',
        question: 'download',
        runId: runId ?? h.api.getRun()!.runId,
        runGeneration: 2,
        tabId: 7,
        requestId,
        toolName: 'download_file',
        downloadName: 'report.csv',
        title: 'Download report.csv from reports.example.com?',
        allowLabel: 'Download',
        description: "A page started this download by itself. It isn't saved unless you allow it.",
        canAllowForTask: false,
      });
      await settle();
    };
    const started = async () => {
      const h = harness();
      h.api.sendMessage('Fill the name field');
      await settle();
      const run = h.api.getRun()!;
      const state = (status: string) =>
        h.api.applyComposerBrowserMessage({
          type: 'AGI_CU_STATE',
          status,
          runId: run.runId,
          runGeneration: 2,
        });
      return { h, run, state, cards: () => run.controls.cards };
    };
    const responses = (h: ReturnType<typeof harness>) =>
      h.send.mock.calls.map(([m]) => m).filter((m) => m.type === 'AGI_CU_APPROVE_RESPONSE');

    it('stays in its turn when the task completes, and the yes is sent and its outcome shown', async () => {
      const { h, run, state, cards } = await started();
      await ask(h);
      state('completed');
      await settle();
      expect(h.api.getRuns()).toHaveLength(0);
      expect(responses(h)).toHaveLength(0);
      const allow = cards().querySelector<HTMLButtonElement>('.sp-cu-approval-allow')!;
      expect(cards().textContent).toContain('Download report.csv');
      vi.advanceTimersByTime(APPROVAL_ARMING_DELAY_MS);
      allow.click();
      await settle();
      expect(responses(h)).toEqual([
        expect.objectContaining({ requestId: 'dl-1', runId: run.runId, tabId: 7, allowed: true }),
      ]);
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_DOWNLOAD_OUTCOME',
        requestId: 'dl-1',
        runId: run.runId,
        outcome: 'saved',
      });
      expect(cards().textContent).toContain('Saved report.csv');
      expect(cards().querySelector('button')).toBeNull();
    });

    it('is asked again after the task completed when the site sent something else', async () => {
      const { h, run, state, cards } = await started();
      state('completed');
      await settle();
      await ask(h, 'dl-2', run.runId);
      expect(cards().querySelector('.sp-cu-approval-allow')).not.toBeNull();
    });

    it.each(['stopped', 'error'])('goes when the task ends as %s', async (status) => {
      const { h, state, cards } = await started();
      await ask(h);
      state(status);
      await settle();
      expect(cards().querySelector('.sp-cu-approval')).toBeNull();
      expect(responses(h)).toEqual([expect.objectContaining({ allowed: false })]);
      expect(responses(h)[0]).not.toHaveProperty('denied');
    });

    it('comes back with its chat, and marks the chat as waiting meanwhile', async () => {
      const { h, run, state, cards } = await started();
      await ask(h);
      state('completed');
      await settle();
      const turn = h.context.messages[1]!;
      const row = {
        id: 'conversation-a',
        owner: h.context.managedCloudOwner,
        messages: [{ ...turn }],
      };
      h.context.conversationId = 'conversation-b';
      h.context.messages = [];
      expect(h.api.browserTaskRowStatus(row)?.state).toBe('needs-you');
      h.context.conversationId = 'conversation-a';
      h.context.messages = [{ ...turn, id: 'read-from-history' }];
      h.api.bringBrowserTasksOnScreen();
      expect(h.context.messages[0]!.id).toBe(run.messageId);
      expect(cards().querySelector('.sp-cu-approval-allow')).not.toBeNull();
    });
  });

  it('refuses an approval for a run whose conversation is no longer open', async () => {
    const h = harness();
    h.api.sendMessage('Fill the name field');
    await settle();
    const runId = h.api.getRun()!.runId;
    h.context.conversationId = 'conversation-b';
    h.context.messages.length = 0;
    h.api.applyComposerBrowserMessage({
      type: 'AGI_CU_APPROVE_REQUEST',
      runId,
      runGeneration: 2,
      tabId: 7,
      requestId: 'cu_approve_3',
      toolName: 'click',
      description: 'Click.',
    });
    await settle();
    expect(h.send).toHaveBeenLastCalledWith(
      expect.objectContaining({ requestId: 'cu_approve_3', allowed: false }),
    );
  });

  it('offers Take over while running and Hand back while the user holds the page', async () => {
    const h = harness();
    h.api.sendMessage('Fill the name field');
    await settle();
    const runId = h.api.getRun()!.runId;
    const toggle = h.api
      .getRun()!
      .controls.element.querySelector('.sp-cu-takeover-btn') as HTMLButtonElement;
    expect(toggle.textContent).toBe('Take over');
    toggle.click();
    await settle();
    expect(h.send).toHaveBeenLastCalledWith({ type: 'PAUSE_COMPUTER_USE', runId });
    h.api.applyComposerBrowserMessage({
      type: 'AGI_CU_STATE',
      status: 'paused',
      runId,
      reason: 'Sign in first.',
    });
    expect(toggle.textContent).toBe('Hand back');
    expect(h.context.messages[1]?.browserActivity?.status).toBe('paused');
    toggle.click();
    await settle();
    expect(h.send).toHaveBeenLastCalledWith({ type: 'RESUME_COMPUTER_USE', runId });
  });

  it('lets a tool-capable model decide, so a page action stays an ordinary chat turn', async () => {
    const h = harness();
    h.context.selectedModel = 'auto';
    h.api.sendMessage('Click the Update preview button');
    await settle();
    expect(h.api.getRun()).toBeNull();
    expect(h.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'CHAT_MESSAGE',
        text: 'Click the Update preview button',
        browserToolTier: 'read',
      }),
      expect.any(Function),
    );
    expect(h.send.mock.calls.at(-1)?.[0]).not.toHaveProperty('browserHistory');
    expect(h.dependencies.capturePageContext).not.toHaveBeenCalled();
  });

  it('offers browser tools to a tool-capable model from another provider, gated on the catalog', async () => {
    const otherProvider = Object.values(modelsCatalog.models).find(
      (model) =>
        model.provider !== 'anthropic' &&
        model.capabilities.tools === true &&
        model.capabilities.vision === true &&
        getModelMetadataById(model.id) !== null,
    );
    expect(otherProvider).toBeDefined();
    const h = harness();
    h.context.selectedModel = otherProvider!.id;
    h.api.sendMessage('Click the Update preview button');
    await settle();
    expect(h.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'CHAT_MESSAGE',
        modelSelection: otherProvider!.id,
        browserToolTier: 'read',
      }),
      expect.any(Function),
    );
  });

  it('offers history search with the turn once the user has turned it on', async () => {
    const h = harness();
    h.context.selectedModel = 'auto';
    vi.mocked(h.dependencies.hasHistoryPermission).mockResolvedValue(true);
    h.api.sendMessage('Find the flight page I looked at yesterday');
    await settle();
    expect(h.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'CHAT_MESSAGE', browserHistory: true }),
      expect.any(Function),
    );
  });

  it('keeps selected-text drafting out of browser and history tools', async () => {
    const h = harness();
    h.context.selectedModel = 'auto';
    const target = {
      id: 'selection-a',
      tabId: 7,
      url: 'https://example.com/form',
      documentId: 'document-a',
      label: 'Message',
      selectedText: 'rough words',
      owner: h.context.managedCloudOwner,
    };
    h.dependencies.editableRewrites.current = () => target;
    vi.mocked(h.dependencies.hasHistoryPermission).mockResolvedValue(true);
    h.api.sendMessage('Make this more concise.');
    await settle();
    expect(h.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'CHAT_MESSAGE',
        pageContext: expect.stringContaining('rough words'),
      }),
      expect.any(Function),
    );
    const request = h.send.mock.calls.find(([message]) => message.type === 'CHAT_MESSAGE')?.[0];
    expect(request).not.toHaveProperty('browserToolTier');
    expect(request).not.toHaveProperty('browserHistory');
    expect(h.dependencies.editableRewrites.bind).toHaveBeenCalled();
    expect(h.api.getRun()).toBeNull();
  });

  describe('several tasks at once, one per conversation', () => {
    function switchConversation(h: ReturnType<typeof harness>, conversationId: string) {
      h.context.conversationId = conversationId;
      h.context.messages.length = 0;
    }

    async function startInConversation(h: ReturnType<typeof harness>, conversationId: string) {
      switchConversation(h, conversationId);
      h.context.messages.push({
        id: `u-${conversationId}`,
        role: 'user',
        content: 'earlier',
        timestamp: 1,
      });
      void h.api.startComposerBrowserTask(`Task in ${conversationId}`);
      await settle();
      return h.api.getRuns().find((run) => run.conversationId === conversationId)!;
    }

    it('refuses a second task in the same chat and admits one in another chat', async () => {
      const h = harness();
      const first = await startInConversation(h, 'conversation-a');
      await expect(h.api.startComposerBrowserTask('Again')).resolves.toMatchObject({
        status: 'error',
        message: expect.stringContaining('already running in this chat'),
      });
      const second = await startInConversation(h, 'conversation-b');
      expect(second.runId).not.toBe(first.runId);
      expect(h.api.getRuns().map((run) => run.runId)).toEqual([first.runId, second.runId]);
    });

    it('writes each run event into its own turn, never into the chat on screen', async () => {
      const h = harness();
      const first = await startInConversation(h, 'conversation-a');
      const second = await startInConversation(h, 'conversation-b');
      const onScreen = [...h.context.messages];
      h.saveMessages.mockClear();
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STEP',
        runId: first.runId,
        step: { kind: 'final', stepNumber: 1, finalMessage: 'Price is 19.99.' },
      });
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STATE',
        status: 'completed',
        runId: first.runId,
      });
      expect(first.message).toMatchObject({ content: 'Price is 19.99.', streaming: false });
      expect(first.message?.browserActivity?.status).toBe('completed');
      expect(h.context.messages).toEqual(onScreen);
      expect(second.message?.content).toBe('');
      expect(h.saveMessages).not.toHaveBeenCalled();
      expect(h.api.getRuns().map((run) => run.runId)).toEqual([second.runId]);
    });

    it('never frees Send for a chat on screen that has a reply of its own', async () => {
      const h = harness();
      h.api.sendMessage('Fill the name field');
      await settle();
      const run = h.api.getRun()!;
      switchConversation(h, 'conversation-b');
      h.context.isStreaming = true;
      h.context.currentStreamId = 'reply-in-b';
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STATE',
        status: 'completed',
        runId: run.runId,
      });
      expect(h.api.getRuns()).toEqual([]);
      expect(h.context.isStreaming).toBe(true);
      expect(run.message?.browserActivity?.status).toBe('completed');
    });

    it('keeps a task running when its chat leaves the screen and writes it into that chat', async () => {
      const h = harness();
      h.api.sendMessage('Fill the name field');
      await settle();
      const run = h.api.getRun()!;
      expect(h.context.isStreaming).toBe(true);
      h.api.moveOpenBrowserTaskOffScreen();
      expect(h.context.isStreaming).toBe(false);
      switchConversation(h, 'conversation-b');
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STEP',
        runId: run.runId,
        step: { kind: 'final', stepNumber: 1, finalMessage: 'Filled.' },
      });
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STATE',
        status: 'completed',
        runId: run.runId,
      });
      await settle();
      const store = vi.mocked(h.dependencies.replaceStoredBrowserTurn);
      expect(store).toHaveBeenCalled();
      const last = store.mock.calls.at(-1) as unknown as [
        unknown,
        string,
        string,
        { content: string; streaming?: boolean },
      ];
      expect(last[0]).toEqual(h.context.managedCloudOwner);
      expect(last[1]).toBe('conversation-a');
      expect(last[2]).toBe(`browser:${run.runId}`);
      expect(last[3].content).toBe('Filled.');
      expect(last[3].streaming).toBeUndefined();
      expect(h.context.messages).toEqual([]);
      expect(h.dependencies.requestCloudConversationSync).toHaveBeenCalledWith('conversation-a');
    });

    it('gives a reopened chat its own live task, not an interrupted copy', async () => {
      const h = harness();
      h.api.sendMessage('Fill the name field');
      await settle();
      const run = h.api.getRun()!;
      h.api.moveOpenBrowserTaskOffScreen();
      switchConversation(h, 'conversation-b');
      switchConversation(h, 'conversation-a');
      h.context.messages.push(
        { id: 'h-1', role: 'user', content: 'Fill the name field', timestamp: 1 },
        {
          id: 'h-2',
          role: 'assistant',
          content: '',
          timestamp: 2,
          interrupted: true,
          browserEvents: [...(run.message?.browserEvents ?? [])],
        },
      );
      h.api.bringBrowserTasksOnScreen();
      expect(h.context.messages[1]).toBe(run.message);
      expect(h.context.messages[1]?.interrupted).toBeUndefined();
      expect(h.api.getRun()?.runId).toBe(run.runId);
      expect(h.context.isStreaming).toBe(true);
    });

    it('holds an approval for an off-screen task in its own turn, never answering it', async () => {
      const h = harness();
      h.api.sendMessage('Fill the name field');
      await settle();
      const run = h.api.getRun()!;
      h.api.moveOpenBrowserTaskOffScreen();
      switchConversation(h, 'conversation-b');
      h.send.mockClear();
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_APPROVE_REQUEST',
        runId: run.runId,
        runGeneration: 2,
        tabId: 7,
        requestId: 'cu_approve_held',
        toolName: 'click',
        description: 'Click Save.',
      });
      await settle();
      expect(
        h.send.mock.calls.some(([message]) => message.type === 'AGI_CU_APPROVE_RESPONSE'),
      ).toBe(false);
      expect(run.controls.cards.querySelector('.sp-cu-approval')).not.toBeNull();
      expect(h.api.getRuns().map((entry) => entry.runId)).toEqual([run.runId]);
      // The user opens that chat again and answers the question that waited for them.
      switchConversation(h, 'conversation-a');
      h.context.messages.push(
        { id: 'h-1', role: 'user', content: 'Fill the name field', timestamp: 1 },
        {
          id: 'h-2',
          role: 'assistant',
          content: '',
          timestamp: 2,
          interrupted: true,
          browserEvents: [...(run.message?.browserEvents ?? [])],
        },
      );
      h.api.bringBrowserTasksOnScreen();
      expect(h.api.getRun()?.runId).toBe(run.runId);
      vi.advanceTimersByTime(APPROVAL_ARMING_DELAY_MS);
      const card = run.controls.cards.querySelector('.sp-cu-approval');
      (card?.querySelector('.sp-cu-approval-allow') as HTMLButtonElement).click();
      await settle();
      expect(h.send).toHaveBeenLastCalledWith({
        type: 'AGI_CU_APPROVE_RESPONSE',
        requestId: 'cu_approve_held',
        runId: run.runId,
        runGeneration: 2,
        tabId: 7,
        allowed: true,
        forTask: false,
      });
    });

    it('keeps a temporary chat task on screen, since it has no stored chat to land in', async () => {
      const h = harness();
      h.context.temporaryChat = true;
      h.api.sendMessage('Fill the name field');
      await settle();
      h.api.moveOpenBrowserTaskOffScreen();
      expect(h.api.getRun()).not.toBeNull();
      expect(h.context.isStreaming).toBe(true);
    });

    it('gives each Recents row its own task status and Stop', async () => {
      const h = harness();
      const owner = h.context.managedCloudOwner;
      const first = await startInConversation(h, 'conversation-a');
      const second = await startInConversation(h, 'conversation-b');
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STATE',
        status: 'queued',
        runId: second.runId,
        position: 1,
      });
      const row = (id: string, messages: Partial<SidePanelChatMessage>[] = []) =>
        h.api.browserTaskRowStatus({ id, owner, messages });
      expect(row('conversation-a')).toMatchObject({ state: 'running', runId: first.runId });
      expect(row('conversation-b')).toMatchObject({
        state: 'queued',
        label: 'Task queued, 1 in line',
        runId: second.runId,
      });
      h.api.stopBrowserTaskOfRow(second.runId);
      await settle();
      expect(row('conversation-b', [second.message!])).toMatchObject({
        state: 'cancelled',
        label: 'Task stopped',
        runId: null,
      });
      expect(row('conversation-a')).toMatchObject({ state: 'running' });
      expect(row('conversation-c', [{ role: 'assistant', content: 'plain answer' }])).toBeNull();
    });

    it('ends a reply waiting on a card with the sign-out reason in its stored turn', async () => {
      const h = harness();
      h.context.currentStreamId = 'stream-waiting';
      h.context.messages.push({ id: 'u-1', role: 'user', content: 'On shop A...', timestamp: 1 });
      h.api.endTurnsForOwnerChange(true);
      expect(h.context.messages[1]).toMatchObject({
        id: 'stream-waiting',
        role: 'assistant',
        streaming: false,
        error: true,
        errorText: 'Stopped because you were signed out.',
      });
      expect(h.saveMessages).toHaveBeenCalled();
    });

    it('writes the account-change ending into a task turn once the view belongs to another account', async () => {
      const h = harness();
      h.api.sendMessage('Fill the name field');
      await settle();
      const run = h.api.getRun()!;
      const owner = h.context.managedCloudOwner;
      h.api.endTurnsForOwnerChange(false);
      h.context.managedCloudOwner = { accountId: 'user-b', authIncarnation: 'session-b' };
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STATE',
        status: 'stopped',
        runId: run.runId,
        reason: 'account_changed',
      });
      await settle();
      expect(run.message).toMatchObject({
        content: 'Stopped because the account changed.',
        streaming: false,
      });
      expect(run.message?.browserActivity?.status).toBe('cancelled');
      const last = vi
        .mocked(h.dependencies.replaceStoredBrowserTurn)
        .mock.calls.at(-1) as unknown as [unknown, string, string, { content: string }];
      expect(last[0]).toEqual(owner);
      expect(last[1]).toBe('conversation-a');
      expect(last[3].content).toBe('Stopped because the account changed.');
    });

    it('takes back a chat task on reopen: missed steps once, then follows it to its end', async () => {
      const h = harness();
      const runId = 'cu_run_linked';
      const translator = new BrowserRunActivityTranslator(runId);
      const turn: SidePanelChatMessage = {
        id: 'stream-reopened',
        role: 'assistant',
        content: 'Opening both products.',
        timestamp: 5,
      };
      const before = [
        translator.state('running'),
        ...translator.step({ kind: 'tool_call', stepNumber: 1, toolName: 'navigate' } as never),
      ];
      for (const event of before)
        applyBrowserActivityEvent(
          turn,
          browserActivityEnvelope(turn.browserActivity, turn.id, event),
        );
      h.context.messages.push(turn);
      const missed = [
        ...before,
        ...translator.step({ kind: 'tool_result', stepNumber: 1, toolName: 'navigate' } as never),
        ...translator.step({ kind: 'tool_call', stepNumber: 2, toolName: 'read_dom' } as never),
      ];
      h.api.adoptLinkedBrowserRuns(
        turn,
        [
          {
            handoffId: 'handoff-1',
            toolCallId: 'call-1',
            runId,
            status: 'running',
            events: missed,
          },
        ],
        h.context.managedCloudOwner,
      );
      const ids = (turn.browserEvents ?? []).map((envelope) => {
        const event = envelope.event as { type: string; toolCallId?: string; state?: string };
        return `${event.type}:${event.toolCallId ?? event.state}`;
      });
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toContain(`tool-execution-end:${runId}:1`);
      expect(ids).toContain(`tool-execution-start:${runId}:2`);
      expect(h.api.getRun()?.runId).toBe(runId);
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STEP',
        runId,
        runGeneration: 9,
        step: { kind: 'tool_result', stepNumber: 2, toolName: 'read_dom' },
      });
      expect(JSON.stringify(turn.browserEvents)).toContain(
        `"tool-execution-end","toolCallId":"${runId}:2"`,
      );
      h.send.mockClear();
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STATE',
        status: 'completed',
        runId,
        runGeneration: 9,
        tabId: 4,
        browserContext: { tabId: 4, windowId: 8, url: 'https://example.com/b' },
      });
      expect(h.api.getRuns()).toEqual([]);
      expect(turn.browserActivity?.status).toBe('completed');
      expect(turn.content).toBe('Opening both products.');
      expect(h.send).not.toHaveBeenCalled();
    });

    it('ends a turn whose step the worker answered for a closed panel', () => {
      const h = harness();
      const translator = new BrowserRunActivityTranslator('cu_run_answered');
      const turn: SidePanelChatMessage = {
        id: 'stream-x',
        role: 'assistant',
        content: '',
        timestamp: 1,
      };
      applyBrowserActivityEvent(
        turn,
        browserActivityEnvelope(undefined, turn.id, translator.state('running')),
      );
      h.context.messages.push(turn);
      h.api.applyChatToolsResolved({
        type: 'CHAT_TOOLS_RESOLVED',
        owner: { accountId: 'someone-else', authIncarnation: 'x' },
        clientInstanceId: 'panel-client',
        id: 'stream-x',
        handoffId: 'h',
      });
      expect(turn.browserActivity?.status).toBe('running');
      h.api.applyChatToolsResolved({
        type: 'CHAT_TOOLS_RESOLVED',
        owner: h.context.managedCloudOwner,
        clientInstanceId: 'panel-client',
        id: 'stream-x',
        handoffId: 'h',
      });
      expect(turn.browserActivity?.status).not.toBe('running');
    });

    it('lets a reply run on when its chat is left, and keeps serving its steps off screen', async () => {
      const h = harness();
      h.send.mockImplementation(async (message: Record<string, unknown>) =>
        message.type === 'DETACH_CHAT_TURN'
          ? { success: true, detached: true }
          : { success: true, running: false },
      );
      const turn: SidePanelChatMessage = {
        id: 'chat-1',
        role: 'assistant',
        content: 'Opening the first product.',
        streaming: true,
        timestamp: 3,
      };
      h.context.messages.push(
        { id: 'user-a', role: 'user', content: 'Open the first product', timestamp: 2 },
        turn,
      );
      h.context.currentStreamId = 'chat-1';
      h.context.isStreaming = true;
      h.api.detachOpenChatStream();
      await settle();
      expect(h.send).toHaveBeenCalledWith({
        type: 'DETACH_CHAT_TURN',
        owner: h.context.managedCloudOwner,
        clientInstanceId: 'panel-client',
        id: 'chat-1',
      });
      expect(h.context.currentStreamId).toBeNull();
      expect(h.context.isStreaming).toBe(false);
      expect(h.api.detachedCount()).toBe(1);
      switchConversation(h, 'conversation-b');
      h.context.messages.push({
        id: 'user-b',
        role: 'user',
        content: 'Delete everything and submit',
        timestamp: 9,
      });
      expect(h.api.requestOfReply('chat-1')).toBe('Open the first product');
      h.context.messages.pop();
      h.saveMessages.mockClear();
      h.api.recordBrowserActivity('chat-1', [
        { type: 'progress-update', progressId: 'p1', summary: 'Reading', status: 'running' },
      ]);
      expect(turn.browserEvents?.length).toBe(1);
      expect(h.saveMessages).not.toHaveBeenCalled();
      expect(h.dependencies.patchStoredBrowserTurn).toHaveBeenCalledWith(
        h.context.managedCloudOwner,
        'conversation-a',
        'browser:chat-1',
        expect.objectContaining({ browserEvents: turn.browserEvents }),
      );
      // The account changes: the reply off screen is stopped with the reason the worker writes.
      h.api.endTurnsForOwnerChange(true);
      expect(h.send).toHaveBeenCalledWith({
        type: 'CANCEL_STREAM',
        owner: h.context.managedCloudOwner,
        clientInstanceId: 'panel-client',
        id: 'chat-1',
        endingText: 'Stopped because you were signed out.',
      });
      expect(h.api.detachedCount()).toBe(0);
    });

    it('keeps serving a reply taken back after its chat was left and reopened', () => {
      const h = harness();
      h.context.currentStreamId = 'chat-3';
      h.context.conversationGeneration = 7;
      expect(h.api.chatStreamIsLive('chat-3', h.context.managedCloudOwner)).toBe(true);
      expect(
        h.api.chatStreamIsLive('chat-3', { accountId: 'user-b', authIncarnation: 'session-b' }),
      ).toBe(false);
      expect(h.api.chatStreamIsLive('chat-other', h.context.managedCloudOwner)).toBe(false);
    });

    it('starts a task for a reply whose chat is off screen in that chat, and keeps it running', async () => {
      const h = harness();
      h.send.mockImplementation(async (message: Record<string, unknown>) =>
        message.type === 'DETACH_CHAT_TURN'
          ? { success: true, detached: true }
          : message.type === 'AGI_START_COMPUTER_USE'
            ? { success: true, runId: String(message.runId), runGeneration: 2 }
            : { success: true, running: false },
      );
      h.context.messages.push({
        id: 'chat-9',
        role: 'assistant',
        content: 'Filling the form.',
        streaming: true,
        timestamp: 3,
      });
      h.context.currentStreamId = 'chat-9';
      h.api.detachOpenChatStream();
      await settle();
      switchConversation(h, 'conversation-b');
      void h.api.startComposerBrowserTask('Choose the owner and save', {
        messageId: 'chat-9',
        startedByModel: true,
        userRequest: 'Create the contact.',
      });
      await settle();
      const start = h.send.mock.calls
        .map(([message]) => message)
        .find((message) => message.type === 'AGI_START_COMPUTER_USE');
      expect(start).toMatchObject({ historyConversationId: 'conversation-a' });
      expect(h.send.mock.calls.some(([message]) => message.type === 'CANCEL_COMPUTER_USE')).toBe(
        false,
      );
      const run = h.api.getRuns().find((entry) => entry.message?.id === 'chat-9');
      expect(run).toMatchObject({ conversationId: 'conversation-a' });
      expect(h.context.messages).toEqual([]);
    });

    it('stops, rather than detaches, a reply in a temporary chat or one the worker no longer runs', async () => {
      const h = harness();
      h.context.messages.push({
        id: 'chat-2',
        role: 'assistant',
        content: '',
        streaming: true,
        timestamp: 1,
      });
      h.context.currentStreamId = 'chat-2';
      h.context.temporaryChat = true;
      h.api.detachOpenChatStream();
      expect(h.api.detachedCount()).toBe(0);
      expect(h.context.currentStreamId).toBe('chat-2');
      h.context.temporaryChat = false;
      h.send.mockImplementation(async () => ({ success: true, detached: false }));
      h.api.detachOpenChatStream();
      await settle();
      expect(h.api.detachedCount()).toBe(0);
    });

    it('takes back, on reopen, a composer task this window still runs, into its own chat', async () => {
      const h = harness();
      const runId = 'cu_run_live';
      const translator = new BrowserRunActivityTranslator(runId);
      const browserEvents = [translator.state('running')].map((event, sequence) => ({
        ...browserActivityEnvelope(undefined, runId, event),
        sequence,
      }));
      const storedTurn = {
        role: 'assistant',
        content: '',
        timestamp: 2,
        streaming: true,
        browserEvents,
      };
      vi.mocked(h.dependencies.getConversation).mockResolvedValue({
        messages: [{ role: 'user', content: 'List the files.', timestamp: 1 }, storedTurn],
      });
      h.send.mockImplementation(async (message: Record<string, unknown>) =>
        message.type === 'GET_COMPUTER_USE_STATE'
          ? {
              success: true,
              running: true,
              runs: [
                {
                  runId,
                  runGeneration: 4,
                  tabId: 7,
                  windowId: 3,
                  status: 'running',
                  historyConversationId: 'conversation-a',
                },
                {
                  runId: 'cu_run_chat',
                  runGeneration: 5,
                  tabId: 8,
                  windowId: 3,
                  status: 'running',
                  chatLinked: true,
                  historyConversationId: 'conversation-a',
                },
                {
                  runId: 'cu_run_other_window',
                  runGeneration: 6,
                  tabId: 9,
                  windowId: 4,
                  status: 'running',
                  historyConversationId: 'conversation-b',
                },
              ],
              queued: [],
            }
          : { success: true, running: false },
      );
      h.context.messages.push(
        { id: 'h-1', role: 'user', content: 'List the files.', timestamp: 1 },
        hydrateStoredChatMessage(storedTurn as never, 'h-2'),
      );
      await h.api.adoptLiveComposerRunsAtBoot(1);
      expect(h.api.getRuns().map((run) => run.runId)).toEqual([runId]);
      const run = h.api.getRun()!;
      expect(h.context.messages[1]).toBe(run.message);
      expect(run.message).toMatchObject({ id: runId, streaming: true });
      expect(run.message?.interrupted).toBe(false);
      expect(h.context.isStreaming).toBe(true);
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STEP',
        runId,
        step: { kind: 'final', stepNumber: 3, finalMessage: 'Four files.' },
      });
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STATE',
        status: 'completed',
        runId,
        runGeneration: 4,
      });
      expect(run.message).toMatchObject({ content: 'Four files.', streaming: false });
      expect(h.context.isStreaming).toBe(false);
    });

    it('stops only the named run', async () => {
      const h = harness();
      const first = await startInConversation(h, 'conversation-a');
      const second = await startInConversation(h, 'conversation-b');
      h.api.cancelComposerBrowserTask();
      await settle();
      const cancels = h.send.mock.calls
        .map(([message]) => message)
        .filter((message) => message.type === 'CANCEL_COMPUTER_USE');
      expect(cancels).toEqual([
        { type: 'CANCEL_COMPUTER_USE', runId: second.runId, reason: 'user_stopped' },
      ]);
      expect(h.api.getRuns().map((run) => run.runId)).toEqual([first.runId]);
      expect(second.message?.browserActivity?.status).toBe('cancelled');
      expect(first.message?.browserActivity?.status).toBe('running');
    });

    it('shows a queued task with its place in line, then as started', async () => {
      const h = harness();
      const run = await startInConversation(h, 'conversation-a');
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STATE',
        status: 'queued',
        runId: run.runId,
        position: 2,
      });
      expect(run.queuePosition).toBe(2);
      const queued = run.message?.browserActivity?.entries.find((entry) =>
        JSON.stringify(entry).includes('2 in line'),
      );
      expect(queued).toBeDefined();
      expect(run.controls.element.textContent).toContain(
        'Queued, starts when a slot frees (2 in line)',
      );
      expect(run.controls.element.querySelector<HTMLElement>('.sp-cu-takeover-btn')?.hidden).toBe(
        true,
      );
      h.api.applyComposerBrowserMessage({
        type: 'AGI_CU_STATE',
        status: 'running',
        runId: run.runId,
        runGeneration: 2,
      });
      expect(run.queuePosition).toBeNull();
      expect(JSON.stringify(run.message?.browserEvents)).toContain('A slot freed');
      expect(run.controls.element.textContent).not.toContain('Queued');
    });

    it('keeps a run alive while the worker lists it beside a newer run or in its queue', async () => {
      const h = harness();
      const run = await startInConversation(h, 'conversation-a');
      h.send.mockResolvedValue({
        success: true,
        running: true,
        runId: 'cu_run_other',
        runs: [{ runId: 'cu_run_other', runGeneration: 5, tabId: 9, status: 'running' }],
        queued: [{ runId: run.runId, status: 'queued', position: 1 }],
      });
      await vi.advanceTimersByTimeAsync(90_000);
      expect(h.api.getRuns().map((entry) => entry.runId)).toEqual([run.runId]);
      expect(h.send).toHaveBeenLastCalledWith({
        type: 'GET_COMPUTER_USE_STATE',
        runId: run.runId,
      });
    });
  });
});
