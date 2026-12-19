import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { PROJECT_INSTRUCTION_MAX_CHARS } from '@agiworkforce/types';
import { getDefaultWorkspaceFolder } from '../platform/workspaceFolders';

export interface ProjectInstructionSource {
  fileName: string;
  content: string;
  truncated: boolean;
  uri: vscode.Uri;
}

/** One instruction file the CLI says a turn in a folder loads. */
export interface ListedInstructionFile {
  path: string;
}

/**
 * Asks the CLI which instruction files a turn in `folder` loads, in load
 * order, or answers `undefined` when the CLI cannot say.
 */
export type InstructionFileLister = (
  folder: string,
) => Promise<readonly ListedInstructionFile[] | undefined>;

let lister: InstructionFileLister | undefined;

/**
 * The CLI decides which instruction files a turn loads (global file, ancestor
 * folders, the workspace's own files), so previews ask it instead of guessing
 * from the workspace root.
 */
export function setInstructionFileLister(next: InstructionFileLister | undefined): void {
  lister = next;
}

export function projectInstructionFolder(): vscode.WorkspaceFolder | undefined {
  return getDefaultWorkspaceFolder();
}

function displayName(folder: string, filePath: string): string {
  const relative = path.relative(folder, filePath);
  if (relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)) {
    return relative.split(path.sep).join('/');
  }
  const home = os.homedir();
  return filePath.startsWith(`${home}${path.sep}`)
    ? `~/${path.relative(home, filePath).split(path.sep).join('/')}`
    : filePath;
}

/**
 * The instruction files a turn in the working folder loads, with their text
 * for display (cut at the shared preview size). Empty when the CLI cannot
 * answer: a preview never lists files the turn would not load.
 */
export async function loadProjectInstructionSources(): Promise<ProjectInstructionSource[]> {
  const folder = projectInstructionFolder();
  if (folder === undefined || lister === undefined) return [];

  let files: readonly ListedInstructionFile[] | undefined;
  try {
    files = await lister(folder.uri.fsPath);
  } catch {
    return [];
  }
  if (files === undefined) return [];

  const sources: ProjectInstructionSource[] = [];
  for (const file of files) {
    if (typeof file.path !== 'string' || !path.isAbsolute(file.path)) continue;
    const uri = vscode.Uri.file(file.path);
    try {
      const text = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8');
      sources.push({
        fileName: displayName(folder.uri.fsPath, file.path),
        content: text.slice(0, PROJECT_INSTRUCTION_MAX_CHARS),
        truncated: text.length > PROJECT_INSTRUCTION_MAX_CHARS,
        uri,
      });
    } catch {
      continue;
    }
  }
  return sources;
}
