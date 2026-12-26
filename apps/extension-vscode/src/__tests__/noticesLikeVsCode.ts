import { vi } from 'vitest';
import * as vscode from 'vscode';

/**
 * Stands in for the VS Code notification list: a new notice closes an equal one that is still open,
 * and a notice that closes without a press answers undefined. Modals go to `modal`.
 */
export function noticesLikeVsCode(modal: (question: string) => unknown = () => undefined) {
  const open = new Map<string, { answer: (choice: string | undefined) => void; button: string }>();
  const settle = (text: string, press: boolean): void => {
    const notice = open.get(text);
    if (notice === undefined) throw new Error(`No open notice reads: ${text}`);
    open.delete(text);
    notice.answer(press ? notice.button : undefined);
  };
  vi.mocked(vscode.window.showWarningMessage)
    .mockReset()
    .mockImplementation(((text: string, first: unknown) => {
      if (typeof first !== 'string') return Promise.resolve(modal(text));
      if (open.has(text)) settle(text, false);
      return new Promise((answer) => open.set(text, { answer, button: first }));
    }) as never);
  return {
    open: () => [...open.keys()],
    press: (text: string) => settle(text, true),
    close: (text: string) => settle(text, false),
  };
}
