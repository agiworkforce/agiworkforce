import { PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';
import { t } from '../../l10n';
import { Config } from '../../platform/config';
import { enclosingDeclaration } from '../code-lens';

export class AgiHoverProvider implements vscode.HoverProvider {
  provideHover(
    document: vscode.TextDocument,
    position: vscode.Position,
    _token: vscode.CancellationToken,
  ): vscode.Hover | undefined {
    if (!Config.hoverEnabled()) {
      return undefined;
    }

    const wordRange = document.getWordRangeAtPosition(position);
    if (wordRange === undefined) {
      return undefined;
    }

    const target = targetRange(document, position);
    if (target === undefined) return undefined;
    const md = new vscode.MarkdownString(
      `**${PRODUCT_NAMES.code}**, ` +
        [
          commandLink(
            `$(info) ${t('editAction.explain')}`,
            t('editAction.explainTip'),
            'agi-workforce.explain',
            target,
          ),
          commandLink(
            `$(wrench) ${t('editAction.fix')}`,
            t('editAction.fixTip'),
            'agi-workforce.fix',
            target,
          ),
          commandLink(
            `$(beaker) ${t('editAction.tests')}`,
            t('editAction.testsTip'),
            'agi-workforce.generateTests',
            target,
          ),
        ].join(', '),
    );
    md.isTrusted = true;
    md.supportThemeIcons = true;

    return new vscode.Hover(md, wordRange);
  }
}

/**
 * The selection under the pointer, else the declaration around the word, else the word's line. None
 * where a declaration's end cannot be told: an answer for a part of it would leave the rest behind.
 */
function targetRange(
  document: vscode.TextDocument,
  position: vscode.Position,
): vscode.Range | undefined {
  const editor = vscode.window.activeTextEditor;
  if (
    editor?.document.uri.toString() === document.uri.toString() &&
    !editor.selection.isEmpty &&
    editor.selection.contains(position)
  ) {
    return editor.selection;
  }
  const lines = document.getText().split(/\r?\n/u);
  const { line } = position;
  const span = enclosingDeclaration(lines, line, document.languageId);
  if (span === 'unclear') return undefined;
  return span === undefined
    ? new vscode.Range(line, 0, line, (lines[line] ?? '').length)
    : new vscode.Range(span.startLine, 0, span.endLine, span.endCharacter);
}

/**
 * A link carries its arguments as JSON, which would reach the command as a plain object. The editor
 * turns only its own one-based range shape back into a `vscode.Range`, so the link is written in it.
 */
function commandLink(label: string, tooltip: string, command: string, range: vscode.Range): string {
  const argument = {
    startLineNumber: range.start.line + 1,
    startColumn: range.start.character + 1,
    endLineNumber: range.end.line + 1,
    endColumn: range.end.character + 1,
  };
  const query = encodeURIComponent(JSON.stringify([argument]));
  return `[${label}](command:${command}?${query} "${tooltip}")`;
}
