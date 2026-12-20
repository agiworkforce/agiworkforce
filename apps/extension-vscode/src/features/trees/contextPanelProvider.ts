import * as vscode from 'vscode';
import * as fs from 'fs';
import { realpath } from 'node:fs/promises';
import * as path from 'path';
import { resolveContained } from '@agiworkforce/utils/path-containment';
import { describeRejection, safeResolveWorkspacePath } from '../../utils/pathSafety';
import { buildInstructionContextSnapshot, type InstructionContextSnapshot } from '../instructions';
import { projectInstructionFolder } from '../../data/projectInstructions';
import { CliCapabilityAdapter } from '../surfaces/cliCapabilities';
import { resolveTurnAccountContext } from '../surfaces/turnAccountContext';
import { resolvedContextWithholdReason } from '../../data/contextExclusion';
import { inferLanguageFromUri } from '../../data/contextBuilder';

const GROUP_INSTRUCTIONS = 'instructions';
const GROUP_PINNED = 'pinned';

export type WorkspaceContextFileResult =
  { ok: true; uri: vscode.Uri } | { ok: false; message: string };

export async function validateWorkspaceContextFile(
  uri: vscode.Uri,
): Promise<WorkspaceContextFileResult> {
  if (uri.scheme !== 'file') {
    return { ok: false, message: 'Only local workspace files can be added to context.' };
  }
  const resolved = await safeResolveWorkspacePath(uri.fsPath, { allowAbsolute: true });
  if (!resolved.ok) {
    return {
      ok: false,
      message:
        resolved.reason === 'traversal'
          ? 'Path is not inside any open workspace folder.'
          : describeRejection(resolved.reason),
    };
  }

  const withheld =
    (await resolvedContextWithholdReason(uri.fsPath)) ??
    (resolved.uri.fsPath === uri.fsPath
      ? undefined
      : await resolvedContextWithholdReason(resolved.uri.fsPath));
  if (withheld !== undefined) {
    return { ok: false, message: 'This file is withheld by the workspace context policy.' };
  }

  try {
    const stat = await vscode.workspace.fs.stat(resolved.uri);
    if ((stat.type & vscode.FileType.File) === 0) {
      return {
        ok: false,
        message: 'Choose a file. Folder context is not supported by the local runtime.',
      };
    }
  } catch {
    return { ok: false, message: 'The selected workspace file could not be read.' };
  }
  return { ok: true, uri: resolved.uri };
}

/**
 * The files the user added to context and the given editor files (the ones the
 * composer shows as chips) that may go to a turn in `cwd`: inside it, and
 * passing the workspace context policy. Every turn reads context files through
 * here; the panel's own list is unvalidated. Open tabs are never added here on
 * their own: a file reaches a turn only through a chip or an explicit add.
 */
export async function contextFilesForWorkspace(
  cwd: string,
  editorFiles: readonly string[] = [],
): Promise<string[]> {
  let root: string;
  try {
    root = await realpath(cwd);
  } catch {
    return [];
  }
  const selected = new Set([
    ...(getContextPanelProvider()?.getContextFiles() ?? []),
    ...editorFiles,
  ]);
  const allowed = new Set<string>();
  for (const filePath of selected) {
    if (
      !resolveContained(cwd, filePath, { allowAbsolute: true }).ok &&
      !resolveContained(root, filePath, { allowAbsolute: true }).ok
    )
      continue;
    const resolved = await validateWorkspaceContextFile(vscode.Uri.file(filePath));
    if (resolved.ok && resolveContained(root, resolved.uri.fsPath, { allowAbsolute: true }).ok) {
      allowed.add(resolved.uri.fsPath);
    }
  }
  return [...allowed];
}

export class ContextItem extends vscode.TreeItem {
  constructor(
    public readonly filePath: string,
    public readonly isPinned: boolean,
    fileSize: number,
    languageId: string,
  ) {
    super(path.basename(filePath), vscode.TreeItemCollapsibleState.None);

    const sizeLabel = formatFileSize(fileSize);
    this.description = `${languageId}, ${sizeLabel}`;
    this.tooltip = `${vscode.workspace.asRelativePath(filePath)} (${languageId}, ${sizeLabel})`;
    this.contextValue = isPinned ? 'pinnedFile' : 'autoFile';
    this.iconPath = new vscode.ThemeIcon(isPinned ? 'pinned' : 'file');
    this.accessibilityInformation = {
      label: `${path.basename(filePath)}, ${isPinned ? 'pinned' : 'context'} file`,
      role: 'treeitem',
    };
    this.command = {
      command: 'vscode.open',
      title: 'Open',
      arguments: [vscode.Uri.file(filePath)],
    };
  }
}

class ContextGroupItem extends vscode.TreeItem {
  constructor(
    public readonly groupId: typeof GROUP_INSTRUCTIONS | typeof GROUP_PINNED,
    count: number,
  ) {
    const label =
      groupId === GROUP_INSTRUCTIONS ? `Instructions (${count})` : `Pinned Files (${count})`;
    super(label, vscode.TreeItemCollapsibleState.Expanded);
    this.contextValue = `group-${groupId}`;
    this.iconPath = new vscode.ThemeIcon(groupId === GROUP_INSTRUCTIONS ? 'book' : 'pin');
    this.accessibilityInformation = {
      label,
      role: 'treeitem',
    };
  }
}

class InstructionContextItem extends vscode.TreeItem {
  constructor(
    label: string,
    description: string,
    tooltip: string,
    command: vscode.Command,
    icon: string,
  ) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.description = description;
    this.tooltip = tooltip;
    this.command = command;
    this.contextValue = 'instructionContext';
    this.iconPath = new vscode.ThemeIcon(icon);
    this.accessibilityInformation = {
      label: `${label}, ${description}`,
      role: 'treeitem',
    };
  }
}

type ContextTreeNode = ContextGroupItem | ContextItem | InstructionContextItem;

export class ContextPanelProvider
  implements vscode.TreeDataProvider<ContextTreeNode>, vscode.Disposable
{
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<
    ContextTreeNode | undefined | null | void
  >();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private readonly _pinnedFiles: Set<string> = new Set();
  private _instructionContext: InstructionContextSnapshot | undefined;
  private _instructionFolder: string | undefined;
  private readonly _editorListener: vscode.Disposable;
  private _disposed = false;

  private _instructionsRequested = false;

  /**
   * The instruction list comes from the CLI, so it is read the first time the
   * Context surface is shown, not at activation, which would start a runtime
   * for a window that never opens chat.
   */
  constructor(
    private readonly _extensionContext?: vscode.ExtensionContext,
    private readonly _cliCapabilities: CliCapabilityAdapter = new CliCapabilityAdapter(undefined),
  ) {
    this._instructionFolder = projectInstructionFolder()?.uri.fsPath;
    this._editorListener = vscode.window.onDidChangeActiveTextEditor(() => {
      const folder = projectInstructionFolder()?.uri.fsPath;
      if (folder === this._instructionFolder) return;
      this._instructionFolder = folder;
      if (this._instructionsRequested) void this.refreshInstructionContext();
    });
  }

  addFile(uri: vscode.Uri): void {
    if (this._pinnedFiles.has(uri.fsPath)) return;
    this._pinnedFiles.add(uri.fsPath);
    this._onDidChangeTreeData.fire();
  }

  removeFile(uri: vscode.Uri): void {
    if (this._pinnedFiles.delete(uri.fsPath)) {
      this._onDidChangeTreeData.fire();
    }
  }

  clearAll(): void {
    this._pinnedFiles.clear();
    this._onDidChangeTreeData.fire();
  }

  getContextFiles(): string[] {
    return [...this._pinnedFiles];
  }

  refreshAutoContext(): void {
    this._onDidChangeTreeData.fire();
    void this.refreshInstructionContext();
  }

  async refreshInstructionContext(): Promise<void> {
    if (this._extensionContext === undefined || this._disposed) return;
    this._instructionsRequested = true;
    try {
      const turnAccount = await resolveTurnAccountContext(
        this._extensionContext.workspaceState,
        this._extensionContext.secrets,
        this._cliCapabilities,
      );
      this._instructionContext = await buildInstructionContextSnapshot(
        this._extensionContext,
        turnAccount.project,
      );
      if (!this._disposed) this._onDidChangeTreeData.fire();
    } catch {
      this._instructionContext = undefined;
      if (!this._disposed) this._onDidChangeTreeData.fire();
    }
  }

  getTreeItem(element: ContextTreeNode): vscode.TreeItem {
    return element;
  }

  getChildren(element?: ContextTreeNode): ContextTreeNode[] {
    if (element === undefined) {
      if (!this._instructionsRequested) void this.refreshInstructionContext();
      const instructionCount =
        (this._instructionContext?.effectiveScope === 'none' ? 0 : 1) +
        (this._instructionContext?.projectSources.length ?? 0);
      return [
        new ContextGroupItem(GROUP_INSTRUCTIONS, instructionCount),
        new ContextGroupItem(GROUP_PINNED, this._pinnedFiles.size),
      ];
    }
    if (element instanceof ContextGroupItem) {
      return element.groupId === GROUP_INSTRUCTIONS
        ? this._buildInstructionItems()
        : this._buildPinnedItems();
    }
    return [];
  }

  dispose(): void {
    this._disposed = true;
    this._editorListener.dispose();
    this._onDidChangeTreeData.dispose();
  }

  private _buildInstructionItems(): InstructionContextItem[] {
    const snapshot = this._instructionContext;
    if (snapshot === undefined) {
      return [
        new InstructionContextItem(
          'Custom instructions',
          'Configure',
          'Open Personalization to add host-wide or workspace-specific custom instructions.',
          {
            command: 'agi-workforce.openSettings',
            title: 'Open Personalization',
            arguments: ['personalization'],
          },
          'settings-gear',
        ),
      ];
    }

    const items: InstructionContextItem[] = [];
    if (snapshot.effectiveScope !== 'none') {
      const scopeLabel =
        snapshot.effectiveScope === 'workspace' ? 'Workspace override' : 'Host default';
      items.push(
        new InstructionContextItem(
          'Custom instructions',
          `${scopeLabel} · ${snapshot.effective.length} chars`,
          snapshot.turnPrelude,
          {
            command: 'agi-workforce.openSettings',
            title: 'Edit Custom Instructions',
            arguments: ['personalization'],
          },
          'person',
        ),
      );
    }

    for (const source of snapshot.projectSources) {
      items.push(
        new InstructionContextItem(
          source.fileName,
          source.truncated ? 'Runtime source · preview truncated' : 'Runtime source',
          source.content,
          {
            command: 'vscode.open',
            title: 'Open Project Instructions',
            arguments: [vscode.Uri.file(source.path)],
          },
          'repo',
        ),
      );
    }

    if (items.length === 0) {
      items.push(
        new InstructionContextItem(
          'No active instructions',
          'Configure',
          'No custom or project instruction source is active for this workspace.',
          {
            command: 'agi-workforce.openSettings',
            title: 'Open Personalization',
            arguments: ['personalization'],
          },
          'circle-slash',
        ),
      );
    }
    return items;
  }

  private _buildPinnedItems(): ContextItem[] {
    return [...this._pinnedFiles].map((fp) => {
      const { size, languageId } = this._getFileMeta(fp);
      return new ContextItem(fp, true, size, languageId);
    });
  }

  private _getFileMeta(filePath: string): { size: number; languageId: string } {
    let size = 0;
    try {
      size = fs.statSync(filePath).size;
    } catch {
      /* virtual fs */
    }
    return { size, languageId: inferLang(vscode.Uri.file(filePath)) };
  }
}

function inferLang(uri: vscode.Uri): string {
  return inferLanguageFromUri(uri) || 'plaintext';
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0B';
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

let _contextPanelInstance: ContextPanelProvider | undefined;

export function setContextPanelInstance(instance: ContextPanelProvider): void {
  _contextPanelInstance = instance;
}

export function getContextPanelProvider(): ContextPanelProvider | undefined {
  return _contextPanelInstance;
}
