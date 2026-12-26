import * as vscode from 'vscode';
import { realpath } from 'node:fs/promises';
import * as path from 'node:path';
import { CODE_REVIEW_DIAGNOSTIC_SOURCE } from '@agiworkforce/ide-runtime';
import type {
  EditorAnswer,
  EditorProblem,
  EditorProblemSeverity,
  EditorQuery,
  EditorSelection,
  EditorTab,
} from '@agiworkforce/types/protocol';
import { isContainedIn } from '@agiworkforce/utils/path-containment';
import { isPrivateDeveloperOutput } from '../features/sidebar-webview/developerOutput';
import { Config } from '../platform/config';
import { workingTextEditor } from '../platform/lastTextEditor';
import { resolveContextEditor } from './composerContext';
import { gitIgnoredPaths, settingsWithholdReason } from './contextExclusion';
import { recentTerminalCommands } from './terminalOutput';

const MAX_PROBLEMS = 200;
const MAX_PROBLEM_FILES = 400;
const MAX_TABS = 100;
// The runtime removes secrets before it makes its own, shorter cut. These only
// bound the message, so neither cut can leave half of a key.
const MAX_MESSAGE_CHARS = 2_000;
const MAX_SELECTION_CHARS = 16_000;
const MAX_TERMINAL_COMMANDS = 10;

/**
 * Answers what the agent asked about this window, for the session that works in
 * `cwd`. It only reads: nothing here opens, changes or runs anything. A file
 * outside `cwd` never appears, and what a file says is kept back under the same
 * rules as attached editor context.
 */
export async function answerEditorQuery(query: EditorQuery, cwd: string): Promise<EditorAnswer> {
  switch (query.kind) {
    case 'problems':
      return problems(cwd, query.path);
    case 'openTabs':
      return openTabs(cwd);
    case 'terminalCommands':
      return {
        kind: 'terminalCommands',
        commands: recentTerminalCommands(
          cwd,
          Math.max(1, Math.min(query.limit, MAX_TERMINAL_COMMANDS)),
        ),
      };
  }
}

function onDisk(uri: vscode.Uri): boolean {
  return uri.scheme === 'file' || uri.scheme === 'vscode-remote';
}

function relativePath(cwd: string, uri: vscode.Uri): string | undefined {
  if (!onDisk(uri) || !isContainedIn(cwd, uri.fsPath)) return undefined;
  const relative = path.relative(cwd, uri.fsPath).replace(/\\/gu, '/');
  return relative === '' ? undefined : relative;
}

const SEVERITIES: Readonly<Record<number, EditorProblemSeverity>> = {
  0: 'error',
  1: 'warning',
};

function problemOf(file: string, diagnostic: vscode.Diagnostic): EditorProblem {
  const code = typeof diagnostic.code === 'object' ? diagnostic.code.value : diagnostic.code;
  return {
    path: file,
    line: diagnostic.range.start.line + 1,
    column: diagnostic.range.start.character + 1,
    severity: SEVERITIES[diagnostic.severity] ?? 'warning',
    message: diagnostic.message.slice(0, MAX_MESSAGE_CHARS),
    ...(diagnostic.source === undefined ? {} : { source: diagnostic.source }),
    ...(code === undefined ? {} : { code: String(code) }),
  };
}

function reported(diagnostics: readonly vscode.Diagnostic[]): vscode.Diagnostic[] {
  return diagnostics.filter(
    (diagnostic) =>
      diagnostic.severity <= vscode.DiagnosticSeverity.Warning &&
      diagnostic.source !== CODE_REVIEW_DIAGNOSTIC_SOURCE,
  );
}

/** Whether `uri` leads outside `cwd` through a link, or cannot be followed. */
async function leavesFolder(cwd: string, uri: vscode.Uri): Promise<boolean> {
  try {
    return !isContainedIn(await realpath(cwd), await realpath(uri.fsPath));
  } catch {
    return true;
  }
}

async function problems(cwd: string, file: string | undefined): Promise<EditorAnswer> {
  let entries: Array<[vscode.Uri, vscode.Diagnostic[]]>;
  if (file === undefined) {
    entries = vscode.languages.getDiagnostics() as Array<[vscode.Uri, vscode.Diagnostic[]]>;
  } else {
    const uri = vscode.Uri.file(path.resolve(cwd, file));
    if (relativePath(cwd, uri) === undefined) {
      return { kind: 'unavailable', reason: 'That file is outside the folder of this session.' };
    }
    entries = [[uri, vscode.languages.getDiagnostics(uri)]];
  }

  const found = entries.flatMap(([uri, diagnostics]) => {
    const relative = relativePath(cwd, uri);
    const kept = relative === undefined ? [] : reported(diagnostics);
    return relative === undefined || kept.length === 0 ? [] : [{ uri, relative, kept }];
  });
  const candidates = found
    .slice(0, MAX_PROBLEM_FILES)
    .filter(({ uri }) => settingsWithholdReason(uri.fsPath) === undefined);
  const ignored = await gitIgnoredPaths(candidates.map(({ uri }) => uri));
  const shared = [];
  for (const candidate of candidates) {
    if (ignored.has(candidate.uri.fsPath) || (await leavesFolder(cwd, candidate.uri))) continue;
    shared.push(candidate);
  }
  const listed = shared
    .flatMap(({ relative, kept }) => kept.map((diagnostic) => problemOf(relative, diagnostic)))
    .sort((left, right) => Number(right.severity === 'error') - Number(left.severity === 'error'));
  const total = found.reduce((sum, { kept }) => sum + kept.length, 0);
  const answered = listed.slice(0, MAX_PROBLEMS);
  return { kind: 'problems', problems: answered, omitted: total - answered.length };
}

function tabUri(tab: vscode.Tab): vscode.Uri | undefined {
  const input = tab.input as { uri?: vscode.Uri; modified?: vscode.Uri } | undefined;
  return input?.uri ?? input?.modified;
}

async function openTabs(cwd: string): Promise<EditorAnswer> {
  const editor = workingTextEditor();
  const activePath = editor === undefined ? undefined : relativePath(cwd, editor.document.uri);
  const tabs = new Map<string, EditorTab>();
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      const uri = tabUri(tab);
      const relative = uri === undefined ? undefined : relativePath(cwd, uri);
      if (relative === undefined) continue;
      const unsaved = tab.isDirty || tabs.get(relative)?.unsaved === true;
      tabs.set(relative, {
        path: relative,
        ...(relative === activePath ? { active: true } : {}),
        ...(unsaved ? { unsaved: true } : {}),
      });
    }
  }
  const all = [...tabs.values()].sort(
    (left, right) => Number(right.active === true) - Number(left.active === true),
  );
  const listed = all.slice(0, MAX_TABS);
  const selection = editor === undefined ? undefined : await selectionOf(cwd, editor);
  return {
    kind: 'openTabs',
    tabs: listed,
    omitted: all.length - listed.length,
    ...(selection === undefined ? {} : { selection }),
  };
}

async function selectionOf(
  cwd: string,
  editor: vscode.TextEditor,
): Promise<EditorSelection | undefined> {
  const relative = relativePath(cwd, editor.document.uri);
  if (relative === undefined || isPrivateDeveloperOutput(editor.document.uri)) return undefined;
  const { start, end, isEmpty } = editor.selection;
  const wholeLines = end.line > start.line && end.character === 0;
  const place: EditorSelection = {
    path: relative,
    startLine: start.line + 1,
    endLine: wholeLines ? end.line : end.line + 1,
  };
  if (isEmpty || !Config.editorContextAutoAttach() || !Config.editorContextAttachSelection()) {
    return place;
  }
  const resolved = await resolveContextEditor(editor);
  if (typeof resolved === 'string') return place;
  const text = editor.document.getText(editor.selection).slice(0, MAX_SELECTION_CHARS);
  return { ...place, text };
}
