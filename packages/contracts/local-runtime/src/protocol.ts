import type {
  DispatchTaskPendingStep,
  DispatchTaskReplyError,
  DispatchTaskStepReply,
} from '@agiworkforce/types';
import type { BrowserPairingState } from './browser-bridge';
import type { AgiCodeState } from './agi-code';
import type { AgiCodeAsk } from './agi-code-frame';
import type { BrowserPaneState } from './browser-pane';
import type { ComputerUseStatus } from './computer-use';
import type {
  DeveloperSessionEvent,
  DeveloperTurnFailure,
  WorkspaceTerminalViewport,
} from './developer-sessions';
import type { RemoteControlState } from './remote-control';
import type { SimulatorStatus } from './simulator';
import type { DesktopCapability, PermissionScope } from './capabilities';

export const DESKTOP_RUNTIME_CHANNEL = 'agi:desktop-runtime';
export const DESKTOP_RUNTIME_EVENT_CHANNEL = 'agi:desktop-runtime-event';

export const DESKTOP_RUNTIME_ERROR_CODES = [
  'unknown-command',
  'invalid-arguments',
  'permission-denied',
  'outside-workspace',
  'not-found',
  'not-a-directory',
  'not-a-file',
  'too-large',
  'conflict',
  'io-error',
  'unsupported-platform',
  'cancelled',
  'runtime-unavailable',
  'thread-held',
] as const;

export type DesktopRuntimeErrorCode = (typeof DESKTOP_RUNTIME_ERROR_CODES)[number];

export interface DesktopRuntimeErrorShape {
  code: DesktopRuntimeErrorCode;
  message: string;
  /** Present on `permission-denied`, so the caller can raise the right prompt. */
  capability?: DesktopCapability;
  scope?: PermissionScope;
  /**
   * Present when the coding runtime refused a request and said what kind of
   * failure it is and what would fix it, so the page can offer that action.
   */
  failure?: DeveloperTurnFailure;
}

export interface DesktopRuntimeRequest {
  command: string;
  args?: Record<string, unknown>;
}

export type DesktopRuntimeResponse<T = unknown> =
  { ok: true; value: T } | { ok: false; error: DesktopRuntimeErrorShape };

export function runtimeFailure(
  code: DesktopRuntimeErrorCode,
  message: string,
  extra?: {
    capability?: DesktopCapability;
    scope?: PermissionScope;
    failure?: DeveloperTurnFailure;
  },
): DesktopRuntimeResponse<never> {
  const error: DesktopRuntimeErrorShape = { code, message };
  if (extra?.capability) error.capability = extra.capability;
  if (extra?.scope) error.scope = extra.scope;
  if (extra?.failure) error.failure = extra.failure;
  return { ok: false, error };
}

export function runtimeSuccess<T>(value: T): DesktopRuntimeResponse<T> {
  return { ok: true, value };
}

export class DesktopRuntimeError extends Error {
  readonly code: DesktopRuntimeErrorCode;
  readonly capability?: DesktopCapability;
  readonly scope?: PermissionScope;
  readonly failure?: DeveloperTurnFailure;

  constructor(shape: DesktopRuntimeErrorShape) {
    super(shape.message);
    this.name = 'DesktopRuntimeError';
    this.code = shape.code;
    if (shape.capability) this.capability = shape.capability;
    if (shape.scope) this.scope = shape.scope;
    if (shape.failure) this.failure = shape.failure;
  }
}

export const DISPATCH_TASK_RUNNER_READY = 'dispatch_task_runner_ready';
export const DISPATCH_TASK_REPORT = 'dispatch_task_report';

export const DISPATCH_TASK_REPORT_STATUSES = [
  'running',
  'awaiting_input',
  'completed',
  'failed',
  'cancelled',
] as const;

export type DispatchTaskReportStatus = (typeof DISPATCH_TASK_REPORT_STATUSES)[number];

export interface DispatchTaskAssignment {
  requestId: string;
  prompt: string;
  title?: string;
  sentAt: string;
  phoneName: string | null;
}

export interface DispatchTaskReport {
  requestId: string;
  status: DispatchTaskReportStatus;
  conversationId?: string;
  message?: string;
  result?: string;
  error?: string;
  pending?: DispatchTaskPendingStep[];
  replyError?: DispatchTaskReplyError;
}

export type DesktopRuntimeEvent =
  | { kind: 'workspace-changed'; rootId: string }
  | { kind: 'permission-changed'; capability: DesktopCapability; scope: PermissionScope }
  | { kind: 'shell-output'; runId: string; stream: 'stdout' | 'stderr'; chunk: string }
  /** A command was started or has ended, so what `background_activity` lists is another. */
  | { kind: 'background-commands-changed' }
  | { kind: 'browser-pairing-changed'; state: BrowserPairingState }
  | { kind: 'local-chat-delta'; runId: string; channel: 'text' | 'thinking'; delta: string }
  | { kind: 'developer-session'; rootId: string; event: DeveloperSessionEvent }
  | { kind: 'remote-control-changed'; state: RemoteControlState }
  | { kind: 'remote-control-refresh-requested' }
  | { kind: 'computer-use-changed'; status: ComputerUseStatus }
  | { kind: 'update-ready'; version: string }
  | { kind: 'dispatch-task'; task: DispatchTaskAssignment }
  | { kind: 'dispatch-task-cancel'; requestId: string }
  | { kind: 'dispatch-task-reply'; requestId: string; replies: DispatchTaskStepReply[] }
  /** `stepIds` names the device steps whose question is open, from a shell that knows them. */
  | { kind: 'device-prompt-changed'; open: boolean; stepIds?: string[] }
  | { kind: 'computer-use-handed-back' }
  | { kind: 'browser-sign-in-expired' }
  | { kind: 'browser-pane'; state: BrowserPaneState }
  | { kind: 'agi-code'; state: AgiCodeState }
  | { kind: 'agi-code-ask'; place: AgiCodeAsk }
  | { kind: 'simulator-changed'; status: SimulatorStatus }
  | {
      kind: 'developer-terminal';
      rootId: string;
      terminalId: string;
      data?: string;
      exitCode?: number | null;
      viewport?: WorkspaceTerminalViewport;
    };
