import { PRODUCT_BRAND, PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';
import { noticeText } from '../../platform/noticeText';
import { MAX_CONTEXT_LINES, MAX_SUFFIX_LINES } from './inlineCompletionProvider';

export const INLINE_COMPLETIONS_NOTICE_KEY = 'inlineCompletions.firstRunNoticeShown';

export function inlineCompletionsDisclosed(globalState: vscode.Memento): boolean {
  return globalState.get<boolean>(INLINE_COMPLETIONS_NOTICE_KEY) === true;
}

export async function discloseInlineCompletions(globalState: vscode.Memento): Promise<void> {
  if (inlineCompletionsDisclosed(globalState)) return;
  const lines = MAX_CONTEXT_LINES + MAX_SUFFIX_LINES;
  await vscode.window.showInformationMessage(
    noticeText(
      `${PRODUCT_NAMES.code} inline completions start when you close this notice. When you pause ` +
        `typing, up to ${lines} lines of code around the cursor go to the ${PRODUCT_BRAND} API for a ` +
        "suggestion. Files that look like secrets, such as .env or keys, and files you've ignored " +
        `or excluded aren't sent. Turn this off in Settings → ${PRODUCT_NAMES.code}.`,
    ),
    'Got it',
  );
  await globalState.update(INLINE_COMPLETIONS_NOTICE_KEY, true);
}
