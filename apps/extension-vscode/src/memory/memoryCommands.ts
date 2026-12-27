import * as vscode from 'vscode';
import { parseExplicitMemoryCommand } from '@agiworkforce/agent-core';
import {
  PRODUCT_NAMES,
  type ManagedMemoryCommandResponse,
  type UserInput,
} from '@agiworkforce/types';
import { noticeText } from '../platform/noticeText';
import { t } from '../l10n';
import { Config } from '../platform/config';
import type { AccountMemoryStore } from './accountMemoryStore';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export interface MemoryCommandUi {
  /** Asks before a deletion; resolves true only when the person confirms. */
  confirmForget(memories: readonly string[]): Promise<boolean>;
  notify(message: string, kind: 'info' | 'warning'): void;
}

export const vscodeMemoryCommandUi: MemoryCommandUi = {
  async confirmForget(memories) {
    const action = 'Forget';
    const picked = await vscode.window.showWarningMessage(
      memories.length === 1
        ? 'Forget this memory? It is deleted from your account and cannot be restored.'
        : `Forget these ${memories.length} memories? They are deleted from your account and cannot be restored.`,
      { modal: true, detail: memories.map((memory) => `• ${memory}`).join('\n') },
      action,
    );
    return picked === action;
  },
  notify(message, kind) {
    const text = `${PRODUCT_NAMES.code}: ${message}`;
    if (kind === 'warning') void vscode.window.showWarningMessage(noticeText(text));
    else void vscode.window.showInformationMessage(noticeText(text));
  },
};

const SETTLED_WITHOUT_CHANGE = new Set(['refused', 'overruled']);

function noteInput(response: ManagedMemoryCommandResponse): UserInput | undefined {
  const note = response.turnNote?.trim();
  return note ? { type: 'text', text: note, text_elements: [] } : undefined;
}

/**
 * Runs a typed "remember …" or "forget …" through the account's memory command
 * path before the turn, the way the web, desktop and mobile apps do, and
 * returns the server's note for the model as turn input. Recognition is the
 * shared detector the server uses, so both sides agree on what is a command.
 * Nothing runs, and no note is added, while memory is off in the editor, when
 * the text holds no command, or while signed out.
 */
export async function runTurnMemoryCommand(
  text: string,
  store: Pick<AccountMemoryStore, 'runCommand'> | undefined,
  options: { projectId?: string; ui?: MemoryCommandUi } = {},
): Promise<UserInput | undefined> {
  if (!Config.memoryEnabled() || store === undefined) return undefined;
  if (parseExplicitMemoryCommand(text) === null) return undefined;
  const ui = options.ui ?? vscodeMemoryCommandUi;
  const request = {
    message: text,
    conversationId: null,
    projectId: options.projectId && UUID_PATTERN.test(options.projectId) ? options.projectId : null,
  };

  let response: ManagedMemoryCommandResponse | undefined;
  try {
    response = await store.runCommand(request);
    if (response?.requiresConfirmation === true) {
      const memories = (response.memories ?? []).map((memory) => memory.content);
      if (memories.length > 0 && (await ui.confirmForget(memories))) {
        response = await store.runCommand({ ...request, confirmed: true });
      }
    }
  } catch (error) {
    ui.notify(
      `memory did not respond, so nothing was saved or deleted (${error instanceof Error ? error.message : String(error)}).`,
      'warning',
    );
    return undefined;
  }
  if (response?.command == null) return undefined;

  if (response.message !== undefined && response.status !== 'confirmation_required') {
    ui.notify(
      response.message,
      SETTLED_WITHOUT_CHANGE.has(response.status ?? '') ? 'warning' : 'info',
    );
  }
  return noteInput(response);
}

/**
 * A typed "remember …" or "forget …" changes the editor account's memory. While
 * another account runs the chat it does not run, and the person is told that
 * nothing was saved or deleted and why.
 */
export function declineTurnMemoryCommand(
  text: string,
  withheld: { accounts?: { editor: string; cli: string } },
  ui: MemoryCommandUi = vscodeMemoryCommandUi,
): void {
  if (!Config.memoryEnabled() || parseExplicitMemoryCommand(text) === null) return;
  ui.notify(
    withheld.accounts === undefined
      ? t('memory.pausedUntilConfirmed')
      : t('memory.pausedForAccounts', withheld.accounts),
    'warning',
  );
}
