import * as vscode from 'vscode';
import {
  canBeginExplicitCliSignIn,
  canBeginSharedAccountSignIn,
  forgetSharedCredentialRefusal,
  getAccountToken,
  getCloudWebOrigin,
  liftSharedAccountDisable,
} from '../../utils/api';
import { signInToAgiCloud, tryOpenDeviceAuthorizationUrl } from '../account-auth/deviceAuth';
import { offerDeviceCodeActions } from '../account-auth/deviceCodeActions';
import { type CliAccountStatus, type CliCapabilityAdapter } from './cliCapabilities';

export type AccountTokenSource = 'cli' | 'extension';

export async function resolveAccountPresence(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<{ signedIn: boolean; source: AccountTokenSource | 'none'; cli?: CliAccountStatus }> {
  const stored = await getAccountToken(secrets);
  if (stored) return { signedIn: true, source: 'extension' };
  if (!(await canBeginSharedAccountSignIn(secrets))) return { signedIn: false, source: 'none' };

  const status = await adapter.accountStatus();
  if (status.status === 'ok' && status.value.signedIn) {
    return { signedIn: true, source: 'cli', cli: status.value };
  }
  return { signedIn: false, source: 'none' };
}

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The CLI supplies the sign-in page it asks the user to open. It is opened, and
 * its code offered, only when it is on the configured cloud origin over https,
 * or over http for a local server.
 */
function isTrustedVerificationUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.origin === getCloudWebOrigin() &&
      (url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)))
    );
  } catch {
    return false;
  }
}

/**
 * The editor and the agent are one sign-in. The CLI holds the credential the
 * agent runs on, so the sign-in goes through the CLI and the editor adopts it.
 * Only when the CLI cannot start a login does the editor sign in on its own, and
 * then "Signed in." is claimed only if the agent can run too.
 */
export async function signIn(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<boolean> {
  if (!(await canBeginExplicitCliSignIn(secrets))) return signInEditorOnly(secrets, adapter);
  const outcome = await signInThroughCli(secrets, adapter);
  return outcome === 'unavailable' ? signInEditorOnly(secrets, adapter) : outcome;
}

/**
 * The CLI words a locked keychain for someone running it headless, with an
 * environment variable to set. In the editor the next step is to unlock it.
 */
export function plainSignInFailure(reason: string): string {
  return /keyring/iu.test(reason)
    ? "AGI could not save your sign-in to this computer's secure storage. Unlock your keychain or password manager, then sign in again."
    : reason;
}

const CLI_SIGNED_OUT_NOTICE =
  'Signed in to AGI Cloud, but the AGI CLI on this computer is still signed out, so the agent cannot run yet.';
const CLI_UNREACHABLE_NOTICE =
  'Signed in to AGI Cloud, but the AGI CLI could not be reached, so the agent cannot run yet.';
const SIGN_IN_AGENT_ACTION = 'Sign in the agent';

async function signInEditorOnly(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<boolean> {
  if (!(await signInToAgiCloud(secrets))) return false;
  const cli = await adapter.accountStatus();
  if (cli.status === 'ok' && cli.value.signedIn) {
    vscode.window.showInformationMessage('Signed in.');
    return true;
  }
  if (cli.status === 'ok') {
    void vscode.window
      .showWarningMessage(CLI_SIGNED_OUT_NOTICE, SIGN_IN_AGENT_ACTION)
      .then(async (action) => {
        if (action === SIGN_IN_AGENT_ACTION) await signInThroughCli(secrets, adapter);
      });
  } else {
    void vscode.window.showWarningMessage(CLI_UNREACHABLE_NOTICE);
  }
  return true;
}

async function signInThroughCli(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<boolean | 'unavailable'> {
  const challenge = await adapter.login();
  if (challenge.status !== 'ok') return 'unavailable';
  const { loginId, verificationUrl, userCode } = challenge.value;
  if (!isTrustedVerificationUrl(verificationUrl)) return 'unavailable';
  const instruction =
    userCode === undefined
      ? `Finish signing in at ${verificationUrl}.`
      : `Enter code ${userCode} at ${verificationUrl} to finish signing in.`;
  if ((await tryOpenDeviceAuthorizationUrl(verificationUrl)) !== 'opened') {
    void vscode.window.showWarningMessage(instruction, 'Copy sign-in link').then(async (action) => {
      if (action !== 'Copy sign-in link') return;
      await vscode.env.clipboard.writeText(verificationUrl);
    });
  }
  if (userCode !== undefined) offerDeviceCodeActions(userCode, verificationUrl);
  return vscode.window.withProgress<boolean>(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'Signing in…',
      cancellable: true,
    },
    async (progress, cancelToken) => {
      progress.report({
        message:
          userCode === undefined
            ? 'Approve the sign-in in your browser.'
            : 'Approve the code in your browser.',
      });
      const grant = await Promise.race([
        adapter.loginWait(loginId),
        new Promise<undefined>((resolve) => {
          cancelToken.onCancellationRequested(() => resolve(undefined));
        }),
      ]);
      if (grant === undefined) {
        // The wait is still pending in the CLI; end it so a later approval of the
        // code signs nothing in, and say so, since the code notification stays.
        const cancelled = await adapter.cancelLogin(loginId);
        vscode.window.showInformationMessage(
          cancelled.status === 'ok'
            ? 'Sign-in cancelled. The code no longer signs you in.'
            : 'Sign-in cancelled.',
        );
        return false;
      }
      if (grant.status !== 'ok') {
        vscode.window.showErrorMessage(plainSignInFailure(grant.reason));
        return false;
      }
      if (grant.value.outcome === 'completed') {
        await liftSharedAccountDisable(secrets);
        forgetSharedCredentialRefusal();
        if (!(await getAccountToken(secrets))) {
          const action = await vscode.window.showWarningMessage(
            'The CLI signed in, but the editor could not confirm that session.',
            'Sign in to the editor',
          );
          return action === 'Sign in to the editor' ? signInEditorOnly(secrets, adapter) : false;
        }
        vscode.window.showInformationMessage('Signed in.');
        return true;
      }
      vscode.window.showWarningMessage(
        plainSignInFailure(grant.value.message ?? 'Sign-in expired. Start again.'),
      );
      return false;
    },
  );
}
