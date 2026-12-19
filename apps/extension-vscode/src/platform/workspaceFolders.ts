import * as vscode from 'vscode';
import { workingTextEditor } from './lastTextEditor';

let chosenFolder: vscode.WorkspaceFolder | undefined;
let pendingChoice: Promise<vscode.WorkspaceFolder | undefined> | undefined;

function stillOpen(
  folder: vscode.WorkspaceFolder | undefined,
  folders: readonly vscode.WorkspaceFolder[],
): vscode.WorkspaceFolder | undefined {
  if (folder === undefined) return undefined;
  return folders.find((open) => open.uri.toString() === folder.uri.toString());
}

/** The folder the active (or last) text editor belongs to, else the only folder. */
function editorWorkspaceFolder(
  folders: readonly vscode.WorkspaceFolder[],
): vscode.WorkspaceFolder | undefined {
  const editorUri = workingTextEditor()?.document.uri;
  if (editorUri !== undefined) {
    const containing = vscode.workspace.getWorkspaceFolder(editorUri);
    if (containing !== undefined) return containing;
  }
  return folders.length === 1 ? folders[0] : undefined;
}

/**
 * The folder the user is working in, without asking: the editor's folder, else
 * the folder they last picked in this window. Read-only callers use it; an
 * action the user starts still asks when no editor decides, so a remembered
 * pick never sends a commit or a copy to a repository without asking.
 */
function knownWorkspaceFolder(
  folders: readonly vscode.WorkspaceFolder[],
): vscode.WorkspaceFolder | undefined {
  return editorWorkspaceFolder(folders) ?? stillOpen(chosenFolder, folders);
}

/**
 * Like `getActiveWorkspaceFolder` but never shows a picker: background work
 * (model discovery, status, credential sharing) uses this, so a multi-root
 * window is not interrupted at startup. With nothing to go on it takes the
 * first folder, as VS Code itself does for a new terminal.
 */
export function getDefaultWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) return undefined;
  return knownWorkspaceFolder(folders) ?? folders[0];
}

/**
 * The folder an action the user started applies to. In a multi-root window
 * with no editor to go by it asks, offering the last pick first; concurrent
 * callers share one picker, and the answer becomes the default for read-only
 * callers.
 */
export async function getActiveWorkspaceFolder(): Promise<vscode.WorkspaceFolder | undefined> {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) return undefined;
  const known = editorWorkspaceFolder(folders);
  if (known !== undefined) return known;

  const last = stillOpen(chosenFolder, folders);
  const ordered = last === undefined ? folders : [last, ...folders.filter((f) => f !== last)];
  pendingChoice ??= Promise.resolve(
    vscode.window.showQuickPick(
      ordered.map((f) => ({
        label: f.name,
        description: f.uri.fsPath,
        folder: f,
      })),
      { placeHolder: 'Select a workspace folder for this operation' },
    ),
  ).then(
    (picked) => {
      pendingChoice = undefined;
      if (picked !== undefined) chosenFolder = picked.folder;
      return picked?.folder;
    },
    () => {
      pendingChoice = undefined;
      return undefined;
    },
  );
  return pendingChoice;
}

export function getActiveWorkspaceFolderSync(): vscode.WorkspaceFolder | undefined {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) return undefined;
  return knownWorkspaceFolder(folders);
}

export function getAllWorkspaceFolders(): readonly vscode.WorkspaceFolder[] {
  return vscode.workspace.workspaceFolders ?? [];
}

/**
 * On Windows `terminal.sendText` reaches PowerShell or cmd.exe, where POSIX
 * single-quote escaping is wrong; both accept a double-quoted literal with `""`
 * for an embedded quote, and backticks and `$` are stripped because PowerShell
 * would still expand them.
 */
export function shellQuoteForCurrentPlatform(value: string): string {
  if (process.platform === 'win32') {
    const safe = value.replace(/[`$]/g, '');
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return `'${value.replace(/'/g, "'\\''")}'`;
}

const POWERSHELL_SHELL = /(?:^|[\\/])(?:pwsh|powershell)(?:\.exe)?$/iu;

export function shellExecutableForCurrentPlatform(executable: string): string {
  const quoted = shellQuoteForCurrentPlatform(executable);
  if (process.platform === 'win32' && POWERSHELL_SHELL.test(vscode.env.shell ?? '')) {
    return `& ${quoted}`;
  }
  return quoted;
}

export function getWorkspaceDisplayName(): string {
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (folders.length === 0) return '<no workspace>';

  const active = getActiveWorkspaceFolderSync();
  if (active !== undefined) return active.name;

  if (folders.length > 1) {
    return vscode.workspace.name ?? `<${folders.length} roots>`;
  }
  return folders[0]?.name ?? '<no workspace>';
}
