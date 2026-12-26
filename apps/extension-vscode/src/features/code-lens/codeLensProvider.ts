import { PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';

import { t } from '../../l10n';
import { declarationSpan, indentOf, type DeclarationSpan } from './declarationSpan';

interface CachedLensesEntry {
  version: number;
  lenses: vscode.CodeLens[];
}

export class AgiCodeLensProvider implements vscode.CodeLensProvider, vscode.Disposable {
  private readonly _onDidChangeCodeLenses = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this._onDidChangeCodeLenses.event;

  private readonly _cache = new Map<string, CachedLensesEntry>();

  private readonly _closeListener = vscode.workspace.onDidCloseTextDocument((document) => {
    this._cache.delete(document.uri.toString());
  });

  provideCodeLenses(
    document: vscode.TextDocument,
    _token: vscode.CancellationToken,
  ): vscode.CodeLens[] {
    const cacheKey = document.uri.toString();
    const cached = this._cache.get(cacheKey);
    if (cached !== undefined && cached.version === document.version) {
      return cached.lenses;
    }

    const lenses = computeLenses(document);
    this._cache.set(cacheKey, { version: document.version, lenses });
    return lenses;
  }

  refresh(): void {
    this._cache.clear();
    this._onDidChangeCodeLenses.fire();
  }

  dispose(): void {
    this._closeListener.dispose();
    this._onDidChangeCodeLenses.dispose();
    this._cache.clear();
  }
}

function computeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
  const lenses: vscode.CodeLens[] = [];
  const text = document.getText();
  const lines = text.split(/\r?\n/u);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (isFunctionOrClassLine(line, document.languageId)) {
      const span = declarationSpan(lines, i, document.languageId);
      if (span === undefined) continue;
      const lensRange = new vscode.Range(i, 0, i, line.length);
      const targetRange = new vscode.Range(span.startLine, 0, span.endLine, span.endCharacter);

      lenses.push(
        new vscode.CodeLens(lensRange, {
          title: t('editAction.ask'),
          tooltip: t('editAction.askTip', { product: PRODUCT_NAMES.code }),
          command: 'agi-workforce.explain',
          arguments: [targetRange],
        }),
      );

      lenses.push(
        new vscode.CodeLens(lensRange, {
          title: t('editAction.writeTests'),
          tooltip: t('editAction.writeTestsTip', { product: PRODUCT_NAMES.code }),
          command: 'agi-workforce.generateTests',
          arguments: [targetRange],
        }),
      );

      lenses.push(
        new vscode.CodeLens(lensRange, {
          title: t('editAction.refactor'),
          tooltip: t('editAction.refactorTip', { product: PRODUCT_NAMES.code }),
          command: 'agi-workforce.refactor',
          arguments: [targetRange],
        }),
      );

      lenses.push(
        new vscode.CodeLens(lensRange, {
          title: t('editAction.writeDocs'),
          tooltip: t('editAction.writeDocsTip', { product: PRODUCT_NAMES.code }),
          command: 'agi-workforce.docs',
          arguments: [targetRange],
        }),
      );
    }
  }

  for (const note of commentNoteLenses(lines, document.languageId)) {
    const anchor = lines[note.anchorLine]!;
    const lensRange = new vscode.Range(note.anchorLine, 0, note.anchorLine, anchor.length);
    const noteRange = new vscode.Range(
      note.target.startLine,
      0,
      note.target.endLine,
      note.target.endCharacter,
    );

    for (const action of noteActions(note.keyword)) {
      lenses.push(
        new vscode.CodeLens(lensRange, {
          title: action.title,
          tooltip: action.tooltip,
          command: action.command,
          arguments: [noteRange],
        }),
      );
    }
  }

  return lenses;
}

const NOTE_KEYWORD = /\b(TODO|FIXME|HACK|BUG|XXX)\b/;

const COMMENT_PREFIXES = ['//', '/*', '*', '#', '--', '<!--'];

export interface CommentNote {
  keyword: string;
  anchorLine: number;
  target: DeclarationSpan;
}

function isCommentLine(line: string | undefined): boolean {
  const trimmed = (line ?? '').trimStart();
  if (trimmed === '') return false;
  return COMMENT_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

function noteActions(keyword: string): ReadonlyArray<{
  title: string;
  tooltip: string;
  command: string;
}> {
  return [
    {
      title: t('editAction.resolveNote', { keyword }),
      tooltip: t('editAction.resolveNoteTip', { product: PRODUCT_NAMES.code, keyword }),
      command: 'agi-workforce.fix',
    },
    {
      title: t('editAction.ask'),
      tooltip: t('editAction.askNoteTip'),
      command: 'agi-workforce.explain',
    },
  ];
}

function noteTarget(
  lines: readonly string[],
  blockStart: number,
  blockEnd: number,
  languageId: string | undefined,
): DeclarationSpan | undefined {
  const annotated = lines[blockEnd + 1];
  if (annotated !== undefined && annotated.trim() !== '' && !isCommentLine(annotated)) {
    const span = declarationSpan(lines, blockEnd + 1, languageId);
    if (span === undefined) return undefined;
    return { startLine: blockStart, endLine: span.endLine, endCharacter: span.endCharacter };
  }
  return { startLine: blockStart, endLine: blockEnd, endCharacter: (lines[blockEnd] ?? '').length };
}

export function commentNoteLenses(lines: readonly string[], languageId?: string): CommentNote[] {
  const notes: CommentNote[] = [];

  for (let i = 0; i < lines.length; i++) {
    if (!isCommentLine(lines[i])) continue;

    let blockEnd = i;
    while (isCommentLine(lines[blockEnd + 1])) blockEnd++;

    for (let j = i; j <= blockEnd; j++) {
      const match = NOTE_KEYWORD.exec(lines[j] ?? '');
      if (match === null) continue;
      const target = noteTarget(lines, i, blockEnd, languageId);
      if (target !== undefined) notes.push({ keyword: match[1]!, anchorLine: j, target });
      break;
    }

    i = blockEnd;
  }

  return notes;
}

const MAX_LINES_LOOKED_BACK = 1_000;

/**
 * The innermost declaration whose text covers `line`, by the same reading the links above use.
 * "unclear" where one starts above that may reach `line` but whose end cannot be told.
 */
export function enclosingDeclaration(
  lines: readonly string[],
  line: number,
  languageId: string,
): DeclarationSpan | 'unclear' | undefined {
  const last = Math.max(0, line - MAX_LINES_LOOKED_BACK);
  let leastIndent = Number.POSITIVE_INFINITY;
  for (let i = line; i >= last; i--) {
    const text = lines[i] ?? '';
    if (isFunctionOrClassLine(text, languageId)) {
      const span = declarationSpan(lines, i, languageId);
      if (span === undefined) {
        if (leastIndent > indentOf(text)) return 'unclear';
      } else if (span.endLine >= line) return span;
    }
    // A statement no deeper than a declaration above it stands after that declaration.
    if (/^\s*[^\s{}\])]/u.test(text)) leastIndent = Math.min(leastIndent, indentOf(text));
  }
  return undefined;
}

function isFunctionOrClassLine(line: string, languageId: string): boolean {
  const trimmed = line.trimStart();

  if (
    trimmed === '' ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('*') ||
    trimmed.startsWith('/*')
  ) {
    return false;
  }
  if (
    trimmed.startsWith('import ') ||
    trimmed.startsWith('from ') ||
    trimmed.startsWith('require(')
  ) {
    return false;
  }

  switch (languageId) {
    case 'typescript':
    case 'typescriptreact':
    case 'javascript':
    case 'javascriptreact':
      return (
        /^(export\s+)?(default\s+)?(async\s+)?function\s+\w/.test(trimmed) ||
        /^(export\s+)?(default\s+)?class\s+\w/.test(trimmed) ||
        /^(export\s+)?(const|let)\s+\w+\s*=\s*(async\s+)?\(/.test(trimmed) ||
        /^(public|private|protected|static|async)\s+(async\s+)?\w+\s*\(/.test(trimmed)
      );

    case 'python':
      return /^(async\s+)?def\s+\w/.test(trimmed) || /^class\s+\w/.test(trimmed);

    case 'go':
      return /^func\s+/.test(trimmed) || /^type\s+\w+\s+struct\s*\{/.test(trimmed);

    case 'rust':
      return (
        /^(pub\s+)?(async\s+)?fn\s+\w/.test(trimmed) ||
        /^(pub\s+)?struct\s+\w/.test(trimmed) ||
        /^(pub\s+)?enum\s+\w/.test(trimmed) ||
        /^impl\s+/.test(trimmed)
      );

    case 'java':
    case 'kotlin':
      return (
        /^(public|private|protected|static|abstract|final|override)\s+.*\w+\s*\(/.test(trimmed) ||
        /^(public\s+|private\s+|protected\s+)?(abstract\s+|final\s+)?class\s+\w/.test(trimmed) ||
        /^(public\s+|private\s+|protected\s+)?interface\s+\w/.test(trimmed)
      );

    case 'ruby':
      return (
        /^def\s+\w/.test(trimmed) || /^class\s+\w/.test(trimmed) || /^module\s+\w/.test(trimmed)
      );

    case 'php':
      return (
        /^(public|private|protected|static)?\s*(function)\s+\w/.test(trimmed) ||
        /^(abstract\s+|final\s+)?class\s+\w/.test(trimmed)
      );

    case 'c':
    case 'cpp':
    case 'csharp':
      return (
        /^(public|private|protected|static|virtual|override|async)?\s*\w+[\w<>, ]*\s+\w+\s*\(/.test(
          trimmed,
        ) || /^(class|struct|enum)\s+\w/.test(trimmed)
      );

    case 'swift':
      return /^(public\s+|private\s+|internal\s+|open\s+)?(class|struct|enum|func|protocol)\s+\w/.test(
        trimmed,
      );

    default:
      return (
        /^(export\s+)?(async\s+)?function\s+\w/.test(trimmed) ||
        /^(export\s+)?class\s+\w/.test(trimmed) ||
        /^def\s+\w/.test(trimmed) ||
        /^func\s+/.test(trimmed)
      );
  }
}
