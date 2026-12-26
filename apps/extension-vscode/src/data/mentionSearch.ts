/**
 * What `@` offers in the composer: the workspace's files and folders, and the
 * symbols the language servers already know about in them.
 *
 * A symbol resolves to the file and the lines it occupies, so it travels as an
 * ordinary workspace reference and the turn carries the declaration rather
 * than the whole file. Editors without a workspace symbol provider, which
 * includes several VS Code forks, answer with files alone instead of failing.
 */

import * as nodePath from 'path';
import * as vscode from 'vscode';
import { type WorkspaceFileReference } from '../features/chat-participant/promptReferences';
import { resolveContextFile } from './contextExclusion';

export interface MentionTarget extends WorkspaceFileReference {
  label: string;
}

interface MentionCandidate {
  uri: vscode.Uri;
  target: MentionTarget;
}

const FILE_RESULT_LIMIT = 15;
const FOLDER_RESULT_LIMIT = 5;
const SYMBOL_RESULT_LIMIT = 8;
const OPEN_FILE_LIMIT = 8;
const CANDIDATES_PER_RESULT = 4;

function lineLabel(range: WorkspaceFileReference['range']): string {
  if (range === undefined) return '';
  if (range.startLine === range.endLine) return `, line ${range.startLine + 1}`;
  const lastLine = range.endCharacter === 0 ? range.endLine : range.endLine + 1;
  return `, lines ${range.startLine + 1}-${lastLine}`;
}

function selectionIn(uri: vscode.Uri): WorkspaceFileReference['range'] {
  const editor = vscode.window.activeTextEditor;
  if (editor === undefined) return undefined;
  if (editor.document.uri.toString() !== uri.toString()) return undefined;
  if (editor.selection.isEmpty) return undefined;
  return {
    startLine: editor.selection.start.line,
    startCharacter: editor.selection.start.character,
    endLine: editor.selection.end.line,
    endCharacter: editor.selection.end.character,
  };
}

const GLOB_SPECIAL = new Set(['*', '?', '[', ']', '{', '}', ',', '!', '\\']);

/**
 * The query as a glob fragment that matches it case-insensitively and never
 * reads it as glob syntax: a letter becomes `[aA]`, a glob character becomes
 * `?`. `?` also matches other characters, so results are checked against the
 * query afterwards (`containsQuery`).
 */
export function queryGlob(query: string): string {
  let glob = '';
  for (const char of query) {
    if (GLOB_SPECIAL.has(char)) {
      glob += '?';
      continue;
    }
    const lower = char.toLowerCase();
    const upper = char.toUpperCase();
    glob +=
      lower !== upper && lower.length === 1 && upper.length === 1 ? `[${lower}${upper}]` : char;
  }
  return glob;
}

/**
 * The glob to search with. In a multi-root window the menu names files with
 * their folder first (`ledger/src/format.js`), but `findFiles` matches paths
 * inside each folder, so a query that starts with a folder name searches that
 * folder for the rest of it.
 */
function searchPattern(query: string, suffix: string): vscode.GlobPattern {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const separator = query.indexOf('/');
  if (folders.length > 1 && separator > 0) {
    const name = query.slice(0, separator).toLowerCase();
    const named = folders.filter((folder) => folder.name.toLowerCase() === name);
    if (named.length === 1 && named[0] !== undefined) {
      return new vscode.RelativePattern(
        named[0],
        `**/*${queryGlob(query.slice(separator + 1))}${suffix}`,
      );
    }
  }
  return `**/*${queryGlob(query)}${suffix}`;
}

function containsQuery(text: string, query: string): boolean {
  return text.toLowerCase().includes(query.toLowerCase());
}

async function fileMatches(
  query: string,
  token: vscode.CancellationToken,
): Promise<MentionCandidate[]> {
  const files = await vscode.workspace.findFiles(
    searchPattern(query, '*'),
    '**/node_modules/**',
    FILE_RESULT_LIMIT * CANDIDATES_PER_RESULT,
    token,
  );
  return files.flatMap((uri) => {
    const path = vscode.workspace.asRelativePath(uri);
    if (!containsQuery(path, query)) return [];
    const range = selectionIn(uri);
    return [
      {
        uri,
        target: {
          path,
          label: `${path}${lineLabel(range)}`,
          ...(range === undefined ? {} : { range }),
        },
      },
    ];
  });
}

async function folderMatches(
  query: string,
  token: vscode.CancellationToken,
): Promise<MentionCandidate[]> {
  const needle = query.toLowerCase();
  const files = await vscode.workspace.findFiles(
    searchPattern(query, '*/**'),
    '**/node_modules/**',
    FOLDER_RESULT_LIMIT * CANDIDATES_PER_RESULT * 4,
    token,
  );
  const folders = new Map<string, MentionCandidate>();
  for (const uri of files) {
    const segments = vscode.workspace.asRelativePath(uri).split('/');
    for (let depth = 1; depth < segments.length; depth++) {
      const folderPath = `${segments.slice(0, depth).join('/')}/`;
      if (!folderPath.toLowerCase().includes(needle)) continue;
      if (!folders.has(folderPath)) {
        // The folder itself is what the context policy checks, not whichever
        // file inside it the search happened to return first.
        const up = segments.length - depth;
        folders.set(folderPath, {
          uri: vscode.Uri.file(nodePath.resolve(uri.fsPath, ...Array<string>(up).fill('..'))),
          target: { path: folderPath, label: `${folderPath}, folder` },
        });
      }
      break;
    }
  }
  return [...folders.values()].sort(
    (left, right) => left.target.path.length - right.target.path.length,
  );
}

function symbolKindLabel(kind: unknown): string {
  const names = vscode.SymbolKind as unknown as Record<number, string> | undefined;
  const name = typeof kind === 'number' && names !== undefined ? names[kind] : undefined;
  return typeof name === 'string' ? name.toLowerCase() : 'symbol';
}

async function symbolMatches(query: string): Promise<MentionCandidate[]> {
  let symbols: vscode.SymbolInformation[] | undefined;
  try {
    symbols = await vscode.commands.executeCommand<vscode.SymbolInformation[]>(
      'vscode.executeWorkspaceSymbolProvider',
      query,
    );
  } catch {
    return [];
  }
  if (!Array.isArray(symbols)) return [];

  const candidates: MentionCandidate[] = [];
  for (const symbol of symbols) {
    const location = symbol.location as vscode.Location | undefined;
    if (location?.uri === undefined || location.range === undefined) continue;
    const path = vscode.workspace.asRelativePath(location.uri);
    const range = {
      startLine: location.range.start.line,
      startCharacter: location.range.start.character,
      endLine: location.range.end.line,
      endCharacter: location.range.end.character,
    };
    candidates.push({
      uri: location.uri,
      target: {
        path,
        range,
        label: `${symbol.name}, ${symbolKindLabel(symbol.kind)}, ${path}${lineLabel(range)}`,
      },
    });
    if (candidates.length === SYMBOL_RESULT_LIMIT * CANDIDATES_PER_RESULT) break;
  }
  return candidates;
}

let runningSearch:
  | { source: vscode.CancellationTokenSource; query: string; result: Promise<MentionTarget[]> }
  | undefined;

/**
 * `@` searches on every keystroke. Each new query cancels the one before it,
 * so a fast typist in a large repository does not leave a file search running
 * per character. A cancelled search answers with the newer search's results
 * when both asked the same thing (the composer shows whichever answer for its
 * current query arrives last), and with nothing otherwise, which the composer
 * drops because the query no longer matches.
 */
export function searchMentionTargets(query: string): Promise<MentionTarget[]> {
  runningSearch?.source.cancel();
  const source = new vscode.CancellationTokenSource();
  const result = searchMentionTargetsWith(query, source.token)
    .then((targets) => {
      if (!source.token.isCancellationRequested) return targets;
      const newer = runningSearch;
      return newer !== undefined && newer.query === query && newer.source !== source
        ? newer.result
        : [];
    })
    .finally(() => {
      if (runningSearch?.source === source) runningSearch = undefined;
      source.dispose();
    });
  runningSearch = { source, query, result };
  return result;
}

/** Before anything is typed after `@`: the files open in tabs, the one in front first. */
function openFiles(): MentionCandidate[] {
  const active = vscode.window.tabGroups.activeTabGroup;
  const groups = [active, ...vscode.window.tabGroups.all.filter((group) => group !== active)];
  const tabs = groups.flatMap((group) =>
    [...group.tabs].sort((a, b) => Number(b.isActive) - Number(a.isActive)),
  );
  const seen = new Set<string>();
  return tabs.flatMap((tab) => {
    const uri = tab.input instanceof vscode.TabInputText ? tab.input.uri : undefined;
    if (uri === undefined || uri.scheme !== 'file' || seen.has(uri.toString())) return [];
    seen.add(uri.toString());
    const path = vscode.workspace.asRelativePath(uri);
    return [{ uri, target: { path, label: path } }];
  });
}

async function searchMentionTargetsWith(
  query: string,
  token: vscode.CancellationToken,
): Promise<MentionTarget[]> {
  if (query === '') {
    const offered: MentionTarget[] = [];
    for (const candidate of openFiles()) {
      if (offered.length === OPEN_FILE_LIMIT || token.isCancellationRequested) break;
      if ((await resolveContextFile(candidate.uri.fsPath)).ok) offered.push(candidate.target);
    }
    return offered;
  }
  const [symbols, files, folders] = await Promise.all([
    symbolMatches(query).catch(() => [] as MentionCandidate[]),
    fileMatches(query, token).catch(() => [] as MentionCandidate[]),
    folderMatches(query, token).catch(() => [] as MentionCandidate[]),
  ]);
  if (token.isCancellationRequested) return [];
  const checked = new Map<string, boolean>();
  for (const candidate of [...symbols, ...files, ...folders.slice(0, FOLDER_RESULT_LIMIT * 2)]) {
    if (token.isCancellationRequested) return [];
    if (!checked.has(candidate.uri.fsPath)) {
      checked.set(candidate.uri.fsPath, (await resolveContextFile(candidate.uri.fsPath)).ok);
    }
  }
  const offered = (candidates: MentionCandidate[], limit: number): MentionTarget[] =>
    candidates
      .filter((candidate) => checked.get(candidate.uri.fsPath) === true)
      .slice(0, limit)
      .map((candidate) => candidate.target);
  const seen = new Set<string>();
  const targets: MentionTarget[] = [];
  for (const target of [
    ...offered(symbols, SYMBOL_RESULT_LIMIT),
    ...offered(folders, FOLDER_RESULT_LIMIT),
    ...offered(files, FILE_RESULT_LIMIT),
  ]) {
    const key = `${target.path}#${target.range?.startLine ?? ''}:${target.range?.endLine ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push(target);
  }
  return targets;
}
