import * as vscode from 'vscode';
import { CODE_REVIEW_DIAGNOSTIC_SOURCE } from '@agiworkforce/ide-runtime';
import { execFile } from 'child_process';
import * as path from 'path';
import { promisify } from 'util';
import { getActiveWorkspaceFolderSync } from '../platform/workspaceFolders';
import { redactWithPolicy } from '@agiworkforce/utils/secret-redaction';
import { gitIgnoredPaths, settingsWithholdReason } from './contextExclusion';
import { isPrivateDeveloperOutput } from '../features/sidebar-webview/developerOutput';

const execFileAsync = promisify(execFile);

const MAX_GIT_DIFF_CHARS = 20_000;
const MAX_FILE_DIFF_CHARS = 8_000;
const MAX_FILE_DIFF_BYTES = 512 * 1024;
const MAX_GIT_LIST_BYTES = 4 * 1024 * 1024;
const MAX_LISTED_GIT_FILES = 8;
const GIT_TIMEOUT_MS = 5000;
const MAX_SELECTION_CHARS = 3000;
const MAX_DIAGNOSTICS = 20;

export interface ActiveFileContext {
  filePath: string;
  relativePath: string;
  languageId: string;
  selectedText: string;
  cursorLine: number;
  cursorCharacter: number;
  lineCount: number;
}

export type EditorContextSource = Pick<vscode.TextEditor, 'document' | 'selection'>;

export interface OpenFileEntry {
  filePath: string;
  relativePath: string;
  languageId: string;
  isActive: boolean;
}

export interface DiagnosticEntry {
  severity: 'error' | 'warning' | 'info' | 'hint';
  message: string;
  line: number;
  column: number;
  source: string;
}

const LANGUAGE_BY_EXTENSION: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescriptreact',
  js: 'javascript',
  jsx: 'javascriptreact',
  py: 'python',
  go: 'go',
  rs: 'rust',
  java: 'java',
  cs: 'csharp',
  cpp: 'cpp',
  c: 'c',
  h: 'c',
  rb: 'ruby',
  php: 'php',
  swift: 'swift',
  kt: 'kotlin',
  json: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  md: 'markdown',
  html: 'html',
  css: 'css',
  scss: 'scss',
  less: 'less',
  sql: 'sql',
  sh: 'shellscript',
  bash: 'shellscript',
  zsh: 'shellscript',
  toml: 'toml',
  xml: 'xml',
  svg: 'xml',
  vue: 'vue',
  svelte: 'svelte',
  mts: 'typescript',
  cts: 'typescript',
  mjs: 'javascript',
  cjs: 'javascript',
  hpp: 'cpp',
  hxx: 'cpp',
  scala: 'scala',
  groovy: 'groovy',
  lua: 'lua',
  r: 'r',
  dart: 'dart',
  zig: 'zig',
  tf: 'terraform',
  dockerfile: 'dockerfile',
};

export function languageIdForExtension(extension: string): string | undefined {
  return LANGUAGE_BY_EXTENSION[extension.toLowerCase()];
}

export function inferLanguageFromUri(uri: vscode.Uri): string {
  const base = path.basename(uri.fsPath).toLowerCase();
  const dot = base.lastIndexOf('.');
  const ext = dot === -1 ? base : base.slice(dot + 1);
  return LANGUAGE_BY_EXTENSION[ext] ?? ext;
}

async function runGit(
  cwd: string,
  args: readonly string[],
  maxBuffer = MAX_GIT_LIST_BYTES,
): Promise<string> {
  const { stdout } = await execFileAsync('git', [...args], {
    cwd,
    timeout: GIT_TIMEOUT_MS,
    maxBuffer,
  });
  return stdout;
}

function listedFiles(files: readonly string[]): string {
  return `${files.slice(0, MAX_LISTED_GIT_FILES).join(', ')}${files.length > MAX_LISTED_GIT_FILES ? '...' : ''}`;
}

/**
 * The changed lines since the last commit, staged ones included, of the files the workspace's
 * private-file rules let out. A deleted file and both names of a renamed one are judged by their
 * own path. Secrets go before a diff is cut, so no half of one is left at the cut.
 */
async function changedLines(cwd: string): Promise<string[]> {
  // Before the first commit there is no HEAD to compare with, only what is staged.
  const base = await runGit(cwd, ['rev-parse', '--verify', '-q', 'HEAD']).then(
    () => 'HEAD',
    () => '--cached',
  );
  // A submodule shown in full would bring the lines of files no rule here has judged, from a git
  // that runs the diff programs the submodule's own settings name.
  const diff = ['diff', base, '--no-renames', '--relative', '--submodule=short'];
  const changed = (await runGit(cwd, [...diff, '--name-only', '-z']))
    .split('\0')
    .filter((file) => file !== '');
  const uriOf = (file: string): vscode.Uri => vscode.Uri.file(path.join(cwd, file));
  const ignored = await gitIgnoredPaths(changed.map(uriOf));
  const isPrivate = (file: string): boolean =>
    settingsWithholdReason(uriOf(file).fsPath) !== undefined || ignored.has(uriOf(file).fsPath);
  const withheld = changed.filter(isPrivate);

  const shown: string[] = [];
  const tooLarge: string[] = [];
  let room = MAX_GIT_DIFF_CHARS;
  for (const file of changed.filter((candidate) => !isPrivate(candidate))) {
    const text =
      room > 0
        ? await runGit(
            cwd,
            [
              '--literal-pathspecs',
              ...diff,
              '--no-ext-diff',
              '--no-textconv',
              '--no-color',
              '--',
              file,
            ],
            MAX_FILE_DIFF_BYTES,
          ).catch(() => undefined)
        : undefined;
    if (text === undefined) {
      tooLarge.push(file);
      continue;
    }
    const safe = redactWithPolicy(text, 'model').trimEnd();
    const limit = Math.min(room, MAX_FILE_DIFF_CHARS);
    shown.push(
      safe.length > limit
        ? `${safe.slice(0, limit)}\n... (the rest of this file is left out)`
        : safe,
    );
    room -= Math.min(safe.length, limit);
  }

  return [
    ...(shown.length > 0 ? [`\nChanges since the last commit:\n${shown.join('\n')}`] : []),
    ...(tooLarge.length > 0 ? [`\nNot shown for size: ${listedFiles(tooLarge)}`] : []),
    ...(withheld.length > 0 ? [`\nLeft out as private: ${listedFiles(withheld)}`] : []),
  ];
}

export class ContextBuilder {
  getActiveFileContext(
    editor: EditorContextSource | undefined = vscode.window.activeTextEditor,
  ): ActiveFileContext | undefined {
    try {
      if (editor === undefined || isPrivateDeveloperOutput(editor.document.uri)) return undefined;

      const { document, selection } = editor;
      let selectedText = document.getText(selection);

      if (selectedText.length > MAX_SELECTION_CHARS) {
        selectedText = selectedText.slice(0, MAX_SELECTION_CHARS) + '\n... (truncated)';
      }

      return {
        filePath: document.uri.fsPath,
        relativePath: vscode.workspace.asRelativePath(document.uri),
        languageId: document.languageId,
        selectedText,
        cursorLine: selection.active.line + 1,
        cursorCharacter: selection.active.character + 1,
        lineCount: document.lineCount,
      };
    } catch {
      return undefined;
    }
  }

  getOpenFilesContext(): OpenFileEntry[] {
    try {
      const entries: OpenFileEntry[] = [];
      const activeUri = vscode.window.activeTextEditor?.document.uri.toString();

      for (const group of vscode.window.tabGroups.all) {
        for (const tab of group.tabs) {
          const input = tab.input;
          if (input instanceof vscode.TabInputText) {
            const uri = input.uri;
            if (isPrivateDeveloperOutput(uri)) continue;
            const languageId = inferLanguageFromUri(uri);
            entries.push({
              filePath: uri.fsPath,
              relativePath: vscode.workspace.asRelativePath(uri),
              languageId,
              isActive: uri.toString() === activeUri,
            });
          }
        }
      }

      return entries;
    } catch {
      return [];
    }
  }

  async getGitContext({ diff = true }: { diff?: boolean } = {}): Promise<string> {
    try {
      const workspaceRoot = getActiveWorkspaceFolderSync()?.uri.fsPath;
      if (workspaceRoot === undefined) return '';

      let statusOutput = '';
      try {
        statusOutput = (await runGit(workspaceRoot, ['status', '--porcelain'])).trimEnd();
      } catch {
        return '';
      }

      if (statusOutput === '') {
        return 'Git: clean working tree, no changes.';
      }

      const parts: string[] = ['Git status:'];

      const lines = statusOutput.split('\n').filter((line) => line.length > 3);
      const staged: string[] = [];
      const modified: string[] = [];
      const untracked: string[] = [];

      for (const line of lines) {
        const index = line.charAt(0);
        const worktree = line.charAt(1);
        const file = line.slice(3);

        if (index === '?' && worktree === '?') {
          untracked.push(file);
        } else if (index !== ' ' && index !== '?') {
          staged.push(file);
        } else if (worktree !== ' ' && worktree !== '?') {
          modified.push(file);
        }
      }

      if (staged.length > 0) {
        parts.push(`  Staged (${staged.length}): ${listedFiles(staged)}`);
      }
      if (modified.length > 0) {
        parts.push(`  Modified (${modified.length}): ${listedFiles(modified)}`);
      }
      if (untracked.length > 0) {
        parts.push(`  Untracked (${untracked.length}): ${listedFiles(untracked)}`);
      }

      if (diff)
        parts.push(
          ...(await changedLines(workspaceRoot).catch(() => [
            '\nThe changed lines could not be read.',
          ])),
        );

      return parts.join('\n');
    } catch {
      return '';
    }
  }

  getDiagnosticsContext(
    editor: EditorContextSource | undefined = vscode.window.activeTextEditor,
  ): DiagnosticEntry[] {
    try {
      if (editor === undefined) return [];

      const allDiagnostics = vscode.languages.getDiagnostics(editor.document.uri);
      if (allDiagnostics.length === 0) return [];

      const diagnostics = allDiagnostics
        .filter(
          (d) =>
            d.severity <= vscode.DiagnosticSeverity.Warning &&
            d.source !== CODE_REVIEW_DIAGNOSTIC_SOURCE,
        )
        .slice(0, MAX_DIAGNOSTICS);
      if (diagnostics.length === 0) return [];

      return diagnostics.map((d) => ({
        severity: this._severityToString(d.severity),
        message: d.message,
        line: d.range.start.line + 1,
        column: d.range.start.character + 1,
        source: d.source ?? '',
      }));
    } catch {
      return [];
    }
  }

  private _severityToString(severity: vscode.DiagnosticSeverity): DiagnosticEntry['severity'] {
    switch (severity) {
      case vscode.DiagnosticSeverity.Error:
        return 'error';
      case vscode.DiagnosticSeverity.Warning:
        return 'warning';
      case vscode.DiagnosticSeverity.Information:
        return 'info';
      case vscode.DiagnosticSeverity.Hint:
        return 'hint';
      default:
        return 'info';
    }
  }
}

let _instance: ContextBuilder | undefined;

export function getContextBuilder(): ContextBuilder {
  if (_instance === undefined) {
    _instance = new ContextBuilder();
  }
  return _instance;
}
