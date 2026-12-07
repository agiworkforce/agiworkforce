import * as vscode from 'vscode';
import {
  canBeginSharedAccountSignIn,
  forgetSharedCredentialRefusal,
  getAccountToken,
  getCloudWebOrigin,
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

export async function signIn(
  secrets: vscode.SecretStorage,
  adapter: CliCapabilityAdapter,
): Promise<boolean> {
  if (!(await canBeginSharedAccountSignIn(secrets))) return signInToAgiCloud(secrets);
  const challenge = await adapter.login();
  if (challenge.status !== 'ok') return signInToAgiCloud(secrets);
  const { loginId, verificationUrl, userCode } = challenge.value;
  if (!isTrustedVerificationUrl(verificationUrl)) return signInToAgiCloud(secrets);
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
      if (grant === undefined) return false;
      if (grant.status !== 'ok') {
        vscode.window.showErrorMessage(grant.reason);
        return false;
      }
      if (grant.value.outcome === 'completed') {
        forgetSharedCredentialRefusal();
        if (!(await getAccountToken(secrets))) {
          const action = await vscode.window.showWarningMessage(
            'The CLI signed in, but the editor could not confirm that session.',
            'Sign in to the editor',
          );
          return action === 'Sign in to the editor' ? signInToAgiCloud(secrets) : false;
        }
        vscode.window.showInformationMessage('Signed in.');
        return true;
      }
      vscode.window.showWarningMessage(grant.value.message ?? 'Sign-in expired. Start again.');
      return false;
    },
  );
}
