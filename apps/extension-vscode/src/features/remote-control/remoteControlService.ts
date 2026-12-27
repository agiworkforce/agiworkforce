import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import os from 'node:os';
import * as vscode from 'vscode';
import WebSocket from 'ws';
import { z } from 'zod';
import {
  IDLE_REMOTE_CONTROL_STATE,
  developerApprovalAllows,
  developerReviewDecision,
  type DeveloperSessionEvent,
  type DeveloperSessionGroup,
  type LocalDeveloperSession,
  type RemoteControlStartRequest,
  type RemoteControlState,
  messageTextInputs,
} from '@agiworkforce/local-runtime-contract';
import {
  LOCAL_CODE_SESSION_ACTIVITY_PATH,
  type LocalCodeSessionActivity,
} from '@agiworkforce/cloud-contracts';
import {
  createCodeSessionActivity,
  createRemoteControlHost,
  developerSessionEventFromNotification,
  type CodeRemoteDependencies,
  type DeveloperSessionActivity,
  type RemoteControlHost,
  type RemotePhoneToConfirm,
} from '@agiworkforce/utils/remote-control';
import { REMOTE_CODE_LIMITS, type ThreadSummary, PRODUCT_NAMES } from '@agiworkforce/types';
import { accountRequestHeaders } from '../../platform/accountHeaders';
import { openedFromNotice } from '../../platform/selfOpenedQuestion';
import { getExtensionVersion } from '../../platform/version';
import { getAccountToken, getCloudWebOrigin } from '../../utils/api';
import { boundedRefusalText } from '../../utils/accountRefusal';
import { t } from '../../l10n';
import { type LocalRuntimePool } from '../../integrations/localRuntimePool';
import { type LocalRuntimeClient } from '../../integrations/localRuntimeClient';
import { chatMode, rememberChatMode } from '../permissions/chatModes';
import {
  approvalAnsweredOnPhone,
  onApprovalAnsweredInEditor,
  type ApprovalAnswer,
} from './approvalAnswers';

const GIT_TIMEOUT_MS = 10_000;
const REPLY_WAIT_MS = 20_000;
const GIT_MAX_BUFFER = 8 * 1024 * 1024;

const pairingResponseSchema = z.object({
  code: z.string().min(1),
  expiresAt: z.number(),
  signaling: z.object({ wsUrl: z.string().min(1) }),
  pairTokens: z.object({ desktop: z.string().min(1) }),
});

const pairingErrorSchema = z.object({
  error: z.union([z.string().min(1), z.object({ message: z.string().min(1) })]),
});

export function pairingRefusalMessage(body: unknown): string | undefined {
  const refusal = pairingErrorSchema.safeParse(body);
  if (!refusal.success) return undefined;
  return boundedRefusalText(
    typeof refusal.data.error === 'string' ? refusal.data.error : refusal.data.error.message,
  );
}

interface RemoteRoot {
  id: string;
  name: string;
  path: string;
}

export class RemoteControlUnavailable extends Error {}

const PHONE_NAME_SHOWN_CHARS = 80;
const ALLOW_PHONE = 'Allow this phone';

function shownPhoneName(name: string | null): string {
  const printable = (name ?? '').replace(/\p{Cc}/gu, ' ').trim();
  if (printable === '') return 'an unnamed phone';
  return printable.length > PHONE_NAME_SHOWN_CHARS
    ? `${printable.slice(0, PHONE_NAME_SHOWN_CHARS)}…`
    : printable;
}

async function confirmPhone({ name, pairingCode }: RemotePhoneToConfirm): Promise<boolean> {
  const question = `Allow ${shownPhoneName(name)} to control coding sessions on this computer?`;
  if (!(await openedFromNotice(question))) return false;
  const choice = await vscode.window.showWarningMessage(
    question,
    {
      modal: true,
      detail: `Pairing code ${pairingCode}\n\nThat phone will be able to read and steer coding sessions on this computer, see their output and file changes, and answer the agent's approval requests, until you stop Remote Control.\n\nAllow it only if this is the phone you just used to scan the code.`,
    },
    ALLOW_PHONE,
  );
  return choice === ALLOW_PHONE;
}

function workspaceRoots(): RemoteRoot[] {
  return (vscode.workspace.workspaceFolders ?? []).map((folder) => ({
    id: createHash('sha256').update(folder.uri.toString()).digest('hex').slice(0, 32),
    name: folder.name,
    path: folder.uri.fsPath,
  }));
}

function git(cwd: string, args: readonly string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      'git',
      [...args],
      { cwd, timeout: GIT_TIMEOUT_MS, maxBuffer: GIT_MAX_BUFFER, windowsHide: true },
      (error, stdout) => resolve(error ? null : stdout),
    );
  });
}

function toSession(rootId: string, thread: ThreadSummary): LocalDeveloperSession {
  return {
    id: thread.id,
    rootId,
    title: thread.title,
    cwd: thread.cwd ?? '',
    model: thread.model ?? null,
    provider: thread.provider ?? null,
    trustMode: thread.trustMode,
    status: thread.status,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
    origin: thread.createdBy,
    ...(thread.location === 'cloud' ? { location: 'cloud' as const } : {}),
    ...(thread.location !== 'cloud' && thread.pinned === true ? { pinned: true as const } : {}),
  };
}

/**
 * Tells the account that a session on this computer needs an approval or has
 * finished, so the paired phone gets a push. Delivery is best effort: a missed
 * notice must never stop or slow the session itself.
 */
export async function postCodeSessionActivity(
  secrets: vscode.SecretStorage,
  activity: LocalCodeSessionActivity,
): Promise<void> {
  const token = await getAccountToken(secrets);
  if (!token) return;
  await fetch(`${getCloudWebOrigin()}${LOCAL_CODE_SESSION_ACTIVITY_PATH}`, {
    method: 'POST',
    headers: { ...accountRequestHeaders(token), 'Content-Type': 'application/json' },
    body: JSON.stringify(activity),
  });
}

async function requestPairing(token: string): Promise<RemoteControlStartRequest> {
  const response = await fetch(`${getCloudWebOrigin()}/api/pair/initiate`, {
    method: 'POST',
    headers: {
      ...accountRequestHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ initiator: 'desktop' }),
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new RemoteControlUnavailable(pairingRefusalMessage(body) ?? t('remote.pairFailed'));
  }
  const pairing = pairingResponseSchema.safeParse(body);
  if (!pairing.success) throw new RemoteControlUnavailable(t('remote.pairFailed'));
  return {
    code: pairing.data.code,
    wsUrl: pairing.data.signaling.wsUrl,
    pairToken: pairing.data.pairTokens.desktop,
    expiresAt: pairing.data.expiresAt,
  };
}

export class VscodeRemoteControl implements vscode.Disposable {
  private _state: RemoteControlState = { ...IDLE_REMOTE_CONTROL_STATE };
  private readonly _changed = new vscode.EventEmitter<RemoteControlState>();
  private readonly _host: RemoteControlHost;
  private readonly _reportActivity: (rootId: string, event: DeveloperSessionEvent) => Promise<void>;
  private readonly _watched = new Map<string, vscode.Disposable[]>();
  private readonly _disposables: vscode.Disposable[] = [];
  private _startAttempt = 0;

  readonly onDidChangeState = this._changed.event;

  constructor(
    private readonly _context: vscode.ExtensionContext,
    private readonly _runtimes: LocalRuntimePool,
  ) {
    this._reportActivity = createCodeSessionActivity({
      sessionTitle: async (rootId, threadId) =>
        (await this._runtime(this._root(rootId)).readThread(threadId)).thread.title.slice(
          0,
          REMOTE_CODE_LIMITS.messageLength,
        ) || null,
      remoteControlActive: () => this.active(),
      report: (activity) => postCodeSessionActivity(this._context.secrets, activity),
    });
    this._host = createRemoteControlHost({
      allowInsecureLoopback: this._context.extensionMode === vscode.ExtensionMode.Development,
      code: this._dependencies(),
      confirmPhone,
      deviceName: () =>
        t('remote.deviceName', { host: os.hostname().replace(/\.local$/iu, '') || 'VS Code' }),
      appVersion: () => getExtensionVersion(),
      createSocket: (wsUrl) =>
        new WebSocket(wsUrl, {
          headers: { Origin: getCloudWebOrigin() },
        }) as unknown as globalThis.WebSocket,
      onStateChanged: (state) => {
        this._state = state;
        if (state.status === 'idle' || state.status === 'error') this._unwatchAll();
        this._changed.fire(state);
      },
    });
    this._disposables.push(
      this._changed,
      vscode.workspace.onDidChangeWorkspaceFolders(() => {
        if (this.active()) this._watchRoots();
      }),
      onApprovalAnsweredInEditor((answer) => this._relayEditorAnswer(answer)),
    );
  }

  state(): RemoteControlState {
    return this._state;
  }

  active(): boolean {
    const { status } = this._state;
    return status === 'waiting' || status === 'connected' || status === 'reconnecting';
  }

  async start(): Promise<RemoteControlState> {
    if (!vscode.workspace.isTrusted) throw new RemoteControlUnavailable(t('remote.trustFirst'));
    if (workspaceRoots().length === 0) {
      throw new RemoteControlUnavailable(t('remote.openFolderFirst'));
    }
    const attempt = ++this._startAttempt;
    let pairing: RemoteControlStartRequest;
    try {
      const token = await getAccountToken(this._context.secrets);
      if (attempt !== this._startAttempt) return this._state;
      if (!token) throw new RemoteControlUnavailable(t('remote.signInFirst'));
      pairing = await requestPairing(token);
    } catch (error) {
      if (attempt !== this._startAttempt) return this._state;
      throw error;
    }
    if (attempt !== this._startAttempt) return this._state;
    const state = this._host.start({ ...pairing });
    this._watchRoots();
    return state;
  }

  stop(): RemoteControlState {
    this._startAttempt += 1;
    this._unwatchAll();
    return this._host.stop();
  }

  dispose(): void {
    this.stop();
    for (const disposable of this._disposables.splice(0)) disposable.dispose();
  }

  private _root(rootId: string): RemoteRoot {
    const root = workspaceRoots().find((candidate) => candidate.id === rootId);
    if (!root) throw new Error(t('remote.folderClosed'));
    return root;
  }

  private _runtime(root: RemoteRoot): LocalRuntimeClient {
    return this._runtimes.forWorkspace(root.path);
  }

  private _relay(rootId: string, event: DeveloperSessionEvent): void {
    this._host.handleSessionEvent(rootId, event);
    this._reportActivity(rootId, event).catch((error: unknown) =>
      console.warn(`[${PRODUCT_NAMES.code}] could not deliver session activity:`, error),
    );
  }

  private _watchRoots(): void {
    const roots = workspaceRoots();
    const current = new Set(roots.map((root) => root.path));
    for (const [rootPath, subscriptions] of this._watched) {
      if (current.has(rootPath)) continue;
      for (const subscription of subscriptions) subscription.dispose();
      this._watched.delete(rootPath);
    }
    for (const root of roots) {
      if (this._watched.has(root.path)) continue;
      let runtime: LocalRuntimeClient;
      try {
        runtime = this._runtime(root);
      } catch (error) {
        console.warn(`[${PRODUCT_NAMES.code}] Remote Control cannot follow ${root.name}`, error);
        continue;
      }
      this._watched.set(root.path, [
        runtime.onNotification((notification) => {
          const event = developerSessionEventFromNotification(
            notification.method,
            notification.params,
          );
          if (event) this._relay(root.id, event);
        }),
        runtime.onEvent((event) => {
          if (event.type === 'runtime_disconnected') {
            this._relay(root.id, { type: 'runtime-stopped', message: event.error });
          }
        }),
      ]);
    }
  }

  private _unwatchAll(): void {
    for (const subscriptions of this._watched.values()) {
      for (const subscription of subscriptions) subscription.dispose();
    }
    this._watched.clear();
  }

  private _relayEditorAnswer(answer: ApprovalAnswer): void {
    if (!this.active()) return;
    const root = workspaceRoots().find((candidate) => candidate.path === answer.cwd);
    if (!root) return;
    this._relay(root.id, {
      type: 'approval-answered',
      threadId: answer.threadId,
      turnId: answer.turnId,
      requestId: answer.requestId,
      decision: answer.approved ? 'approve_once' : 'deny',
      approved: answer.approved,
    });
  }

  private async _listRoot(root: RemoteRoot): Promise<DeveloperSessionGroup> {
    const branch = (await git(root.path, ['rev-parse', '--abbrev-ref', 'HEAD']))?.trim() || null;
    const group: DeveloperSessionGroup = {
      rootId: root.id,
      name: root.name,
      path: root.path,
      branch,
      sessions: [],
    };
    try {
      const { threads } = await this._runtime(root).listThreads({
        cwd: root.path,
        includeCloud: true,
      });
      group.sessions = threads.map((thread) => toSession(root.id, thread));
    } catch (error) {
      group.unavailable = {
        message: error instanceof Error ? error.message : t('remote.runtimeUnavailable'),
        hint: t('remote.runtimeHint'),
      };
    }
    return group;
  }

  private async _readActivity(
    root: RemoteRoot,
    threadId: string,
  ): Promise<DeveloperSessionActivity> {
    const runtime = this._runtime(root);
    const [read, activeTurn] = await Promise.all([
      runtime.readThread(threadId),
      runtime.reconnectThread(threadId).catch(() => null),
    ]);
    return {
      transcript: {
        session: toSession(root.id, read.thread),
        messages: read.messages,
        truncated: read.transcriptTruncated,
        activeTurn: null,
      },
      branch: read.thread.gitBranch ?? null,
      fileChanges: read.fileChanges ?? [],
      activeTurn:
        activeTurn === null
          ? null
          : {
              turnId: activeTurn.turnId,
              partialResponse: activeTurn.partialResponse,
              pendingApprovals: activeTurn.pendingApprovals.map((approval) => ({
                requestId: approval.requestId,
                summary: approval.summary,
                detail: approval.detail,
              })),
            },
    };
  }

  private _dependencies(): Omit<CodeRemoteDependencies, 'send'> {
    return {
      listSessions: async () => ({
        groups: await Promise.all(workspaceRoots().map((root) => this._listRoot(root))),
      }),
      readActivity: (rootId, threadId) => this._readActivity(this._root(rootId), threadId),
      startTurn: async (request) => {
        const root = this._root(request.rootId);
        const lease = await this._runtimes
          .startingTurn(root.path, AbortSignal.timeout(REPLY_WAIT_MS))
          .catch(() => {
            throw new Error(t('runtime.sendAgainLater'));
          });
        const shown = chatMode(this._context, request.threadId);
        void rememberChatMode(this._context, request.threadId, shown).catch(() => undefined);
        const turn = await this._runtime(root)
          .startTurn({
            threadId: request.threadId,
            cwd: root.path,
            input: messageTextInputs(request.text, request.added),
            agentMode: shown.mode,
            ...(shown.editAutomatically ? { requireShellApproval: true } : {}),
          })
          .finally(() => lease.done());
        return { turnId: turn.id };
      },
      interruptTurn: async (rootId, threadId, turnId) => {
        await this._runtime(this._root(rootId)).interruptTurn({ threadId, turnId });
        return true;
      },
      answerApproval: async (answer) => {
        const root = this._root(answer.rootId);
        const runtime = this._runtime(root);
        const approved = developerApprovalAllows(answer.decision);
        await runtime.respondToApproval({
          threadId: answer.threadId,
          turnId: answer.turnId,
          requestId: answer.requestId,
          decision: developerReviewDecision(answer),
        });
        if (answer.decision === 'deny_and_stop') {
          await runtime.interruptTurn({ threadId: answer.threadId, turnId: answer.turnId });
        }
        this._relay(root.id, {
          type: 'approval-answered',
          threadId: answer.threadId,
          turnId: answer.turnId,
          requestId: answer.requestId,
          decision: answer.decision,
          approved,
        });
        approvalAnsweredOnPhone({
          cwd: root.path,
          threadId: answer.threadId,
          turnId: answer.turnId,
          requestId: answer.requestId,
          approved,
        });
        return { status: 'applied' };
      },
      readDiff: (rootId, paths) =>
        paths.length === 0
          ? Promise.resolve(null)
          : git(this._root(rootId).path, [
              'diff',
              '--no-color',
              '--no-ext-diff',
              '--no-textconv',
              '--submodule=short',
              'HEAD',
              '--',
              ...paths,
            ]),
      startSession: async (rootId, title) => {
        const root = this._root(rootId);
        const thread = await this._runtime(root).startThread({
          cwd: root.path,
          ...(title ? { title } : {}),
        });
        return { threadId: thread.id };
      },
      defaultRoot: () => {
        const [root] = workspaceRoots();
        return root ? { id: root.id, name: root.name } : null;
      },
    };
  }
}
