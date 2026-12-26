import { PRODUCT_NAMES } from '@agiworkforce/types';
import { diffLineBlocks } from '@agiworkforce/utils';
import * as vscode from 'vscode';
import { noticeText } from './noticeText';
import { t } from '../l10n';
import { supportsVersionedEditorEdits } from './versionedEditorEdits';

export function extractCodeBlock(text: string, lang: string): string | undefined {
  const escapedLang = lang.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const langPattern = new RegExp('```(?:' + escapedLang + ')\\s*\\n([\\s\\S]*?)```', 'i');
  const langMatch = langPattern.exec(text);
  if (langMatch?.[1] !== undefined) {
    return langMatch[1].trimEnd();
  }

  const anyPattern = /```(?:\w*)\s*\n([\s\S]*?)```/;
  const anyMatch = anyPattern.exec(text);
  if (anyMatch?.[1] !== undefined) {
    return anyMatch[1].trimEnd();
  }

  return undefined;
}

/** Shows a proposed change in the editor, with Accept and Reject on it. `DiffDecorationProvider` is one. */
export interface EditReview {
  showDiff(
    editor: vscode.TextEditor,
    originalText: string,
    newText: string,
    range: vscode.Range,
    options?: { filePath?: string },
  ): unknown;
}

let editReview: EditReview | undefined;

/** Names where finished edits are reviewed. Without one, a result opens as text beside the code. */
export function setEditReview(review: EditReview): vscode.Disposable {
  editReview = review;
  return new vscode.Disposable(() => {
    if (editReview === review) editReview = undefined;
  });
}

/** The answer as it would stand in the file: its own code, the line endings and tail of the old text. */
function replacementText(original: string, codeBlock: string): string {
  const tail = /\s*$/u.exec(original)?.[0] ?? '';
  const lineEnding = original.includes('\r\n') ? '\r\n' : '\n';
  return codeBlock.replace(/\r?\n/gu, lineEnding) + tail;
}

function onlyAddsLines(original: string, replacement: string): boolean {
  return diffLineBlocks(original, replacement).every((block) => block.oldLines.length === 0);
}

async function isWritableDocument(document: vscode.TextDocument): Promise<boolean> {
  if (document.isUntitled) return true;
  if (vscode.workspace.fs.isWritableFileSystem(document.uri.scheme) !== true) return false;
  try {
    const { permissions = 0 } = await vscode.workspace.fs.stat(document.uri);
    return (permissions & vscode.FilePermission.Readonly) === 0;
  } catch {
    return false;
  }
}

function announceReview(document: vscode.TextDocument, answer: string, commandLabel: string): void {
  const message = t('editAction.ready', {
    product: PRODUCT_NAMES.code,
    file: vscode.workspace.asRelativePath(document.uri),
  });
  const explained = answer.replace(/```[\s\S]*?```/gu, '').trim() !== '';
  if (!explained) {
    void vscode.window.showInformationMessage(noticeText(message));
    return;
  }
  const readExplanation = t('editAction.readExplanation');
  void vscode.window.showInformationMessage(noticeText(message), readExplanation).then((choice) => {
    if (choice === readExplanation) void showLlmResultInNewTab(answer, commandLabel);
  });
}

/**
 * Puts a finished answer where the person decides on it: written at once when `autoApply` is on and
 * the editor guards the write, otherwise shown in the file to accept or reject, otherwise as text
 * beside the code. Answers `accepted` only for a change it wrote itself.
 */
export async function applyLlmEdit(
  editor: vscode.TextEditor,
  selection: vscode.Selection,
  llmResponse: string,
  commandLabel: string,
  options: {
    autoApply?: boolean;
    /** For commands that must leave the code alone: an answer that drops a line is shown as text. */
    additionsOnly?: boolean;
    expectedDocument: Pick<vscode.TextDocument, 'uri' | 'version'>;
    cancellationToken?: vscode.CancellationToken;
  },
): Promise<'accepted' | undefined> {
  const document = editor.document;
  const expectedDocument = options.expectedDocument;
  const cancelled = (): boolean => options.cancellationToken?.isCancellationRequested === true;
  const isCurrent = (): boolean =>
    vscode.workspace.isTrusted &&
    !document.isClosed &&
    document.version === expectedDocument.version &&
    document.uri.toString() === expectedDocument.uri.toString();
  const showAsText = async (warning?: string): Promise<undefined> => {
    if (cancelled()) return undefined;
    if (warning !== undefined) vscode.window.showWarningMessage(noticeText(warning));
    await showLlmResultInNewTab(llmResponse, commandLabel);
    return undefined;
  };
  if (cancelled()) return undefined;

  const codeBlock = extractCodeBlock(llmResponse, document.languageId);
  if (codeBlock === undefined || selection.isEmpty) return showAsText();

  const autoApply = options.autoApply === true && (await supportsVersionedEditorEdits());
  if (cancelled()) return undefined;
  const changed = t(autoApply ? 'applyEdit.autoApplyFailed' : 'applyEdit.applyFailed');
  if (!isCurrent()) return showAsText(changed);

  const original = document.getText(selection);
  const replacement = replacementText(original, codeBlock);
  if (options.additionsOnly === true && !onlyAddsLines(original, replacement)) return showAsText();
  if (replacement === original) {
    void vscode.window.showInformationMessage(
      t('editAction.nothingToChange', { product: PRODUCT_NAMES.code }),
    );
    return showAsText();
  }

  if (autoApply) {
    let applied = false;
    try {
      applied = await editor.edit((edit) => edit.replace(selection, replacement));
    } catch {
      applied = false;
    }
    return applied ? 'accepted' : showAsText(changed);
  }

  const review = editReview;
  if (review === undefined || !(await isWritableDocument(document))) return showAsText();
  if (cancelled()) return undefined;
  if (!isCurrent()) return showAsText(changed);

  const visible = vscode.window.visibleTextEditors.find(
    (candidate) => candidate.document === document,
  );
  try {
    review.showDiff(visible ?? editor, original, replacement, selection, {
      filePath: vscode.workspace.asRelativePath(document.uri),
    });
  } catch {
    return showAsText();
  }
  announceReview(document, llmResponse, commandLabel);
  return undefined;
}

export async function showLlmResultInNewTab(content: string, label: string): Promise<void> {
  const doc = await vscode.workspace.openTextDocument({
    content: `# ${PRODUCT_NAMES.code}, ${label}\n\n${content}`,
    language: 'markdown',
  });
  await vscode.window.showTextDocument(doc, {
    viewColumn: vscode.ViewColumn.Beside,
    preview: true,
  });
}
