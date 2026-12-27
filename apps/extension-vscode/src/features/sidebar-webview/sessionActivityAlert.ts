import { PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';
import {
  codeSessionActivityNotice,
  type LocalCodeSessionActivityEvent,
} from '@agiworkforce/cloud-contracts';
import { noticeText } from '../../platform/noticeText';
import type { ExtToWebviewMessage } from './ChatStateManager';

const OPEN_CHAT = 'Open chat';

function activityEvent(message: ExtToWebviewMessage): LocalCodeSessionActivityEvent | null {
  if (message.type === 'approvalRequested') return 'approval_required';
  if (message.type === 'done') return message.payload?.stopped ? null : 'completed';
  if (message.type === 'error') return 'failed';
  return null;
}

export interface SessionActivityHost {
  reveal: () => void;
  respond: (requestId: string, decision: 'once' | 'deny') => void;
  hasKeyboard: () => boolean;
}

const ALLOW_ONCE = 'Allow once';
const DENY = 'Deny';

function screenReaderInUse(): boolean {
  return vscode.workspace.getConfiguration('editor').get('accessibilitySupport') === 'on';
}

export function alertSessionActivity(
  message: ExtToWebviewMessage,
  host: SessionActivityHost,
): void {
  const event = activityEvent(message);
  if (event === null) return;
  // A person who sees the panel sees the question. A screen reader speaks the notice at once, also
  // when the keyboard is in the editor.
  const spoken = message.type === 'approvalRequested' && !host.hasKeyboard() && screenReaderInUse();
  if (vscode.window.state.focused && !spoken) return;
  const { title, body } = codeSessionActivityNotice(event, 'A coding session');
  if (message.type === 'approvalRequested') {
    const { requestId, summary, question } = message.payload;
    const text = `${PRODUCT_NAMES.code}: ${title}. ${summary}`;
    if (question !== undefined || vscode.window.state.focused) {
      void vscode.window.showWarningMessage(noticeText(text), OPEN_CHAT).then((choice) => {
        if (choice === OPEN_CHAT) host.reveal();
      });
      return;
    }
    void vscode.window
      .showWarningMessage(noticeText(text), ALLOW_ONCE, DENY, OPEN_CHAT)
      .then((choice) => {
        if (choice === ALLOW_ONCE) host.respond(requestId, 'once');
        else if (choice === DENY) host.respond(requestId, 'deny');
        else if (choice === OPEN_CHAT) host.reveal();
      });
    return;
  }
  const text = `${PRODUCT_NAMES.code}: ${title}. ${body}`;
  const shown =
    event === 'failed'
      ? vscode.window.showWarningMessage(noticeText(text), OPEN_CHAT)
      : vscode.window.showInformationMessage(noticeText(text), OPEN_CHAT);
  void shown.then((choice) => {
    if (choice === OPEN_CHAT) host.reveal();
  });
}
