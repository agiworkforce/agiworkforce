import * as vscode from 'vscode';

/**
 * A progress notification cannot carry buttons, so the code gets its own
 * message with the two things a reader does with it: copy it, or open the page
 * that asks for it.
 */
export function offerDeviceCodeActions(userCode: string, verificationUrl: string): void {
  void (async () => {
    try {
      const action = await vscode.window.showInformationMessage(
        `Your sign-in code is ${userCode}`,
        'Copy code',
        'Open browser',
      );
      if (action === 'Copy code') {
        await vscode.env.clipboard.writeText(userCode);
      } else if (action === 'Open browser') {
        await vscode.env.openExternal(vscode.Uri.parse(verificationUrl));
      }
    } catch {
      // The code is also in the sign-in progress; a failed copy or open leaves nothing to undo.
    }
  })();
}
