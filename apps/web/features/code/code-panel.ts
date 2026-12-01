import type { CloudCodeSession } from '@agiworkforce/types';
import type { CodeTurnRecord } from '@agiworkforce/cloud-contracts';
import { EDIT_FILE_TOOL, WRITE_FILE_TOOL } from '@/lib/e2b/execution-tool-names';
import { parseStepExitCode } from '@/lib/services/cloud-code-result';

export const CODE_PANEL_COPY = {
  environment: 'Environment',
  environmentSettings: 'Environment settings',
  environmentFixed: 'Set when the session started. Start a new session to use different settings.',
  environmentNetwork: 'Network access',
  environmentHosts: 'Extra hosts',
  environmentImage: 'Image',
  environmentWorkspace: 'Workspace',
  environmentDefaultImage: 'Default',
  addRepository: 'Add repository…',
  addRepositoryHelp: 'Starts a new session in a repository. Files here stay in this session.',
  context: 'Context',
  contextUsed: 'used',
  contextUnderOne: 'Under 1% used',
  contextTokens: 'tokens',
  outputs: 'Outputs',
  outputsNone: 'Files this session creates or changes appear here.',
  outputsCount: (count: number) => (count === 1 ? '1 file changed.' : `${count} files changed.`),
  outputsNoRepository: 'No repository to push to. Download a file or add a repository.',
  download: 'Download',
  openFile: 'Open',
  changes: 'Changes',
  terminal: 'Terminal',
  agentRan: 'Run by the agent',
  commandFailed: 'Failed',
  commandNoOutput: 'No output',
  showOutput: 'Show output',
  hideOutput: 'Hide output',
  paneLabel: 'File pane',
  readOnly: 'Read-only',
  openFileTree: 'Open file tree',
  showFileTree: 'Show file tree',
  hideFileTree: 'Hide file tree',
  fileTreeLabel: 'Files',
  fileTreeUnavailable: 'The full file list is not available right now.',
  moreActions: 'File actions',
  copyPath: 'Copy path',
  expandPane: 'Expand to full width',
  collapsePane: 'Return to the transcript',
  closePane: 'Close file pane',
  closeTab: 'Close',
  treeTip: 'Browse the project beside your file.',
  treeTipAction: 'Show file tree',
  treeTipDismiss: 'Dismiss',
  openingFile: 'Opening file',
  pickFile: 'Choose a file from the tree.',
  sessionBusy: 'Files open when the current task finishes.',
  sessionClosed: 'This session is closed, so its files can no longer be opened.',
  binaryFile: 'This file is not text. Download it to view it.',
  fileReadFailed: 'This file could not be opened.',
  tryAgain: 'Try again',
} as const;

const DEFAULT_WORKSPACE_PREFIX = '/home/user/';
const RUN_COMMAND_TOOL = 'run_command';
const DELETE_FILE_TOOL = 'delete_file';
const EXIT_MARKER_TAIL = /\n?\[exit (?:-?\d+|unknown)\]\s*$/;
const LEADING_CURRENT_DIRECTORY = /^(?:\.\/)+/;
const PERCENT_MAX = 100;

export function sessionRelativePath(
  path: string,
  workspacePath: string | null | undefined,
): string {
  const trimmed = path.trim();
  const prefixes = [DEFAULT_WORKSPACE_PREFIX];
  if (workspacePath) prefixes.unshift(`${workspacePath.replace(/\/+$/, '')}/`);
  const prefix = prefixes.find((candidate) => trimmed.startsWith(candidate));
  const relative = prefix ? trimmed.slice(prefix.length) : trimmed;
  return relative.replace(LEADING_CURRENT_DIRECTORY, '');
}

interface StepLike {
  toolName: string;
  label: string | null;
  output: string;
  isError: boolean;
}

function stepTarget(step: StepLike): string | null {
  const label = step.label?.trim();
  if (!label) return null;
  const prefix = `${step.toolName} `;
  if (!label.startsWith(prefix)) return null;
  return label.slice(prefix.length).trim() || null;
}

export function turnOutputPaths(
  turns: readonly Pick<CodeTurnRecord, 'steps'>[],
  workspacePath: string | null | undefined,
): string[] {
  const paths = new Set<string>();
  for (const turn of turns) {
    for (const step of turn.steps) {
      const target = stepTarget(step);
      if (target === null) continue;
      const path = sessionRelativePath(target, workspacePath);
      if (!path) continue;
      if (step.toolName === DELETE_FILE_TOOL) {
        paths.delete(path);
      } else if (
        (step.toolName === WRITE_FILE_TOOL || step.toolName === EDIT_FILE_TOOL) &&
        !step.isError
      ) {
        paths.add(path);
      }
    }
  }
  return [...paths];
}

export function sessionOutputPaths(
  turns: readonly Pick<CodeTurnRecord, 'steps'>[],
  changedFiles: readonly { path: string; state: string }[],
  workspacePath: string | null | undefined,
): string[] {
  const paths = new Set(turnOutputPaths(turns, workspacePath));
  for (const file of changedFiles) {
    if (file.state !== 'deleted') paths.add(file.path);
  }
  return [...paths];
}

export interface AgentCommand {
  id: string;
  at: string;
  command: string;
  output: string;
  exitCode: number | null;
  failed: boolean;
}

export function agentCommands(
  turns: readonly Pick<CodeTurnRecord, 'id' | 'at' | 'steps'>[],
): AgentCommand[] {
  const commands: AgentCommand[] = [];
  for (const turn of turns) {
    for (const step of turn.steps) {
      if (step.toolName !== RUN_COMMAND_TOOL) continue;
      const command = step.label?.trim();
      if (!command) continue;
      const exitCode = parseStepExitCode(step.output);
      commands.push({
        id: `${turn.id}-${step.index}`,
        at: turn.at,
        command,
        output: step.output.replace(EXIT_MARKER_TAIL, '').trimEnd(),
        exitCode,
        failed: step.isError || (exitCode !== null && exitCode !== 0),
      });
    }
  }
  return commands;
}

export interface ContextReading {
  tokens: number;
  percent: number | null;
}

export function contextReading(
  session: Pick<CloudCodeSession, 'contextInputTokens' | 'contextOutputTokens'>,
  contextWindow: number | null,
): ContextReading {
  const tokens = session.contextInputTokens + session.contextOutputTokens;
  if (contextWindow === null || contextWindow <= 0) return { tokens, percent: null };
  return {
    tokens,
    percent: Math.min(PERCENT_MAX, Math.max(0, Math.round((tokens / contextWindow) * PERCENT_MAX))),
  };
}

export interface FileTreeNode {
  name: string;
  path: string;
  children: FileTreeNode[] | null;
}

export function buildFileTree(paths: readonly string[]): FileTreeNode[] {
  const root: FileTreeNode = { name: '', path: '', children: [] };
  for (const path of [...new Set(paths)]) {
    const parts = path.split('/').filter(Boolean);
    let parent = root;
    parts.forEach((part, index) => {
      const full = parts.slice(0, index + 1).join('/');
      const isFile = index === parts.length - 1;
      const siblings = parent.children ?? [];
      let node = siblings.find((candidate) => candidate.name === part);
      if (!node) {
        node = { name: part, path: full, children: isFile ? null : [] };
        siblings.push(node);
        parent.children = siblings;
      }
      parent = node;
    });
  }
  const sortLevel = (nodes: FileTreeNode[]): FileTreeNode[] =>
    nodes
      .map((node) => (node.children ? { ...node, children: sortLevel(node.children) } : node))
      .sort((a, b) => {
        if ((a.children === null) !== (b.children === null)) return a.children === null ? 1 : -1;
        return a.name.localeCompare(b.name);
      });
  return sortLevel(root.children ?? []);
}

export function fileNameOf(path: string): string {
  return path.split('/').at(-1) ?? path;
}

export function directoryOf(path: string): string {
  const parts = path.split('/');
  return parts.length > 1 ? parts.slice(0, -1).join('/') : '';
}
