import * as vscode from 'vscode';
import { noticeText } from '../../platform/noticeText';

/**
 * Internal commands behind the links in the sign-in progress. They are not
 * contributed, so they never appear in the Command Palette.
 */
export const COPY_SIGN_IN_CODE_COMMAND = 'agi-workforce.copySignInCode';
export const COPY_SIGN_IN_LINK_COMMAND = 'agi-workforce.copySignInLink';

interface PendingSignIn {
  readonly userCode: string | undefined;
  readonly verificationUrl: string;
  readonly cancel: vscode.EventEmitter<void>;
  cancelled: boolean;
}

/** What a surface (the sidebar, the editor chat) shows while a sign-in waits for approval. */
export interface PendingSignInView {
  readonly userCode: string | null;
  readonly verificationUrl: string;
}

let pending: PendingSignIn | undefined;
let copyCommands: vscode.Disposable[] | undefined;
const pendingChanged = new vscode.EventEmitter<PendingSignInView | null>();

/**
 * Fires with the code and page when a device sign-in starts waiting, and with
 * null once it settles, so a surface can show "Waiting for approval" in place of
 * its own Sign in action instead of offering a second sign-in.
 */
export const onDidChangePendingSignIn = pendingChanged.event;

export function currentPendingSignIn(): PendingSignInView | null {
  return pending === undefined
    ? null
    : { userCode: pending.userCode ?? null, verificationUrl: pending.verificationUrl };
}

function setPending(next: PendingSignIn | undefined): void {
  pending = next;
  pendingChanged.fire(currentPendingSignIn());
}

/**
 * Cancels the sign-in that is waiting, as the progress notification's Cancel
 * does. Returns false when no sign-in is waiting.
 */
export function cancelPendingSignIn(): boolean {
  const sign = pending;
  if (sign === undefined || sign.cancelled) return false;
  sign.cancelled = true;
  sign.cancel.fire();
  return true;
}

const ENDED_NOTICE = 'That sign-in has ended. Start it again to get a new code.';

async function copyPending(
  pick: (sign: PendingSignIn) => string | undefined,
  copied: string,
): Promise<void> {
  const value = pending === undefined ? undefined : pick(pending);
  if (value === undefined) {
    void vscode.window.showInformationMessage(ENDED_NOTICE);
    return;
  }
  try {
    await vscode.env.clipboard.writeText(value);
    vscode.window.setStatusBarMessage(copied, 3_000);
  } catch {
    // The code and the link stay readable in the progress notification.
  }
}

function ensureCopyCommands(): void {
  if (copyCommands !== undefined) return;
  copyCommands = [
    vscode.commands.registerCommand(COPY_SIGN_IN_CODE_COMMAND, () =>
      copyPending((sign) => sign.userCode, 'Sign-in code copied.'),
    ),
    vscode.commands.registerCommand(COPY_SIGN_IN_LINK_COMMAND, () =>
      copyPending((sign) => sign.verificationUrl, 'Sign-in link copied.'),
    ),
  ];
}

export type DeviceCodeBrowserState = 'opened' | 'not-opened';

export interface DeviceCodePrompt {
  /** Text for the "Signing in…" progress notification, with markdown links. */
  readonly message: string;
  /** Ends the prompt: its copy links stop working once the sign-in settled. */
  readonly settle: () => void;
  /** Fires when a surface cancelled this sign-in through {@link cancelPendingSignIn}. */
  readonly onCancel: vscode.Event<void>;
  readonly isCancelled: () => boolean;
}

/**
 * The code and what a reader does with it (copy it, open or copy the page that
 * asks for it) live inside the progress notification, because that is the one
 * notification that closes when the sign-in ends. A separate message with
 * buttons cannot be dismissed by an extension, so it outlived a finished
 * sign-in with a code that no longer meant anything.
 */
export function presentDeviceCode(
  code: string | undefined,
  verificationUrl: string,
  browser: DeviceCodeBrowserState,
  whereTheBrowserOpens?: string,
): DeviceCodePrompt {
  ensureCopyCommands();
  // The only links in the notification are the ones written here.
  const userCode = code === undefined ? undefined : noticeText(code);
  const sign: PendingSignIn = {
    userCode: code,
    verificationUrl,
    cancel: new vscode.EventEmitter<void>(),
    cancelled: false,
  };
  setPending(sign);
  const where = whereTheBrowserOpens === undefined ? '' : ` ${whereTheBrowserOpens}`;
  const openLink = `[Open the sign-in page](${verificationUrl})`;
  const copyLink = `[Copy link](command:${COPY_SIGN_IN_LINK_COMMAND})`;
  const copyCode = `[Copy code](command:${COPY_SIGN_IN_CODE_COMMAND})`;
  let message: string;
  if (browser === 'opened') {
    message =
      userCode === undefined
        ? `Approve the sign-in in your browser.${where} ${openLink}`
        : `Approve code ${userCode} in your browser.${where} ${copyCode}, ${openLink}`;
  } else {
    message =
      userCode === undefined
        ? `The sign-in page did not open.${where} ${openLink} or ${copyLink} to finish signing in.`
        : `The sign-in page did not open.${where} ${openLink} or ${copyLink}, then approve code ${userCode}. ${copyCode}`;
  }
  return {
    message,
    settle: () => {
      if (pending === sign) setPending(undefined);
      sign.cancel.dispose();
    },
    onCancel: sign.cancel.event,
    isCancelled: () => sign.cancelled,
  };
}

/** Test seam: forget the pending sign-in and the registered copy commands. */
export function resetDeviceCodePromptForTests(): void {
  pending?.cancel.dispose();
  pending = undefined;
  for (const command of copyCommands ?? []) command.dispose();
  copyCommands = undefined;
}
