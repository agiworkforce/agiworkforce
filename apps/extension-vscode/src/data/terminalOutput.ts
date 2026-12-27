import type { EditorTerminalCommand } from '@agiworkforce/types/protocol';

export interface TerminalOutput {
  terminalName: string;
  transcript: string;
}

export interface TerminalOutputSource {
  latestOutput(): TerminalOutput | undefined;
  /** The newest commands run in `folder`, oldest first. */
  recentCommands?(folder: string, limit: number): EditorTerminalCommand[];
}

let source: TerminalOutputSource | undefined;

export function setTerminalOutputSource(next: TerminalOutputSource | undefined): void {
  source = next;
}

export function latestTerminalOutput(): TerminalOutput | undefined {
  return source?.latestOutput();
}

export function recentTerminalCommands(folder: string, limit: number): EditorTerminalCommand[] {
  return source?.recentCommands?.(folder, limit) ?? [];
}
