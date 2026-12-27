import type { ComputerUsePhase } from './computer-use';
import type { RemoteControlStatus } from './remote-control';

export interface BackgroundCodingRuntime {
  rootId: string;
  rootName: string;
  startedAtMs: number;
  workingTurns: number;
}

export interface BackgroundCommandRun {
  runId: string;
  command: string;
  rootId: string;
  rootName: string;
  startedAtMs: number;
  /** Started to keep running, such as a dev server, rather than to finish and report. */
  background: boolean;
  /** The last address on this computer the run printed, which the preview can open. */
  previewUrl?: string;
}

/** A command that ran when the app closed unexpectedly. The app cannot read or stop it any more. */
export interface BackgroundLeftCommand {
  id: string;
  /** The names of its programs that still run, or null when it is not known whether any does. */
  programs: string[] | null;
}

export interface BackgroundActivity {
  codingRuntimes: BackgroundCodingRuntime[];
  commands: BackgroundCommandRun[];
  /** Absent from a shell that does not keep track of them. */
  leftCommands?: BackgroundLeftCommand[];
  computerUse: ComputerUsePhase;
  remoteControl: RemoteControlStatus;
  browserPaired: boolean;
}

export const BACKGROUND_WORK_KINDS = [
  'coding-runtime',
  'command',
  'computer-use',
  'remote-control',
] as const;

export type BackgroundWorkKind = (typeof BACKGROUND_WORK_KINDS)[number];

export function isBackgroundWorkKind(value: unknown): value is BackgroundWorkKind {
  return typeof value === 'string' && (BACKGROUND_WORK_KINDS as readonly string[]).includes(value);
}
