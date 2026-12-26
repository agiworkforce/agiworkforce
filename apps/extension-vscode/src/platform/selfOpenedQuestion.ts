import { PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';
import { t } from '../l10n';

const openNotices = new Map<string, Promise<boolean>>();

/**
 * Announces a question nobody opened, and resolves true once the person asks to see it. A modal
 * takes the keyboard from whoever is typing and gives Return and Space its first button, so a
 * modal that would open by itself opens from this notice instead.
 *
 * VS Code closes an open notice when an equal one comes, so the last one stands for them all.
 */
export function openedFromNotice(question: string): Promise<boolean> {
  const review = t('webview.turnFiles.review');
  // VS Code turns [label](command:…) in a notice into a link that runs the command.
  const text = `${PRODUCT_NAMES.code}: ${question}`.replaceAll('](', '] (');
  const shown = Promise.resolve(vscode.window.showWarningMessage(text, review));
  const answer: Promise<boolean> = shown.then((choice) => {
    const newest = openNotices.get(text);
    if (choice !== review && newest !== undefined && newest !== answer) return newest;
    if (newest === answer) openNotices.delete(text);
    return choice === review;
  });
  openNotices.set(text, answer);
  return answer;
}
