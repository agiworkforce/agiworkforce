import { PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';
import { t } from '../l10n';

/**
 * Announces a question nobody opened, and resolves true once the person asks to see it. A modal
 * takes the keyboard from whoever is typing and gives Return and Space its first button, so a
 * modal that would open by itself opens from this notice instead.
 */
export async function openedFromNotice(question: string): Promise<boolean> {
  const review = t('webview.turnFiles.review');
  return (
    (await vscode.window.showWarningMessage(`${PRODUCT_NAMES.code}: ${question}`, review)) ===
    review
  );
}
