import { PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';
import { noticeText } from '../platform/noticeText';
import { getCloudWebOrigin } from '../utils/api';

export const CLI_INSTALL_COMMAND = 'curl -fsSL https://agiworkforce.com/install.sh | bash';

const CLI_RELEASE_FEED_PATH = '/api/releases/cli/latest';
const RELEASE_CHECK_TIMEOUT_MS = 10_000;
const INSTALL_TERMINAL_NAME = 'Install AGI CLI';
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[.-][0-9A-Za-z.-]+)?$/u;
const INSTALL_DIRECTORY = '~/.agi/bin';

export type CliReleaseState =
  { state: 'published'; version: string } | { state: 'unpublished' } | { state: 'unreachable' };

/**
 * The release the configured service publishes, so the CLI installed is the one
 * that service expects rather than whatever production calls newest.
 */
export async function cliReleaseState(
  origin: string = getCloudWebOrigin(),
  fetchImpl: typeof fetch = fetch,
): Promise<CliReleaseState> {
  try {
    const response = await fetchImpl(`${origin}${CLI_RELEASE_FEED_PATH}`, {
      signal: AbortSignal.timeout(RELEASE_CHECK_TIMEOUT_MS),
    });
    if (response.status === 404) return { state: 'unpublished' };
    if (!response.ok) return { state: 'unreachable' };
    const body = (await response.json()) as { version?: unknown };
    const version = typeof body.version === 'string' ? body.version.replace(/^v/u, '') : '';
    return VERSION_PATTERN.test(version)
      ? { state: 'published', version }
      : { state: 'unreachable' };
  } catch {
    return { state: 'unreachable' };
  }
}

/** The installer line for one validated version. The version never reaches a shell unchecked. */
export function installCommandFor(version: string, modifyPath: boolean): string {
  if (!VERSION_PATTERN.test(version)) throw new Error(`Not a CLI version: ${version}`);
  return `${CLI_INSTALL_COMMAND} -s -- --version ${version}${modifyPath ? '' : ' --no-modify-path'}`;
}

function runInstallerInTerminal(command: string): Promise<number | undefined> {
  const terminal = vscode.window.createTerminal({
    name: INSTALL_TERMINAL_NAME,
    shellPath: 'bash',
    shellArgs: [
      '-c',
      `set -o pipefail; ${command}; status=$?; echo; read -r -p 'Press Enter to close this terminal.' _; exit $status`,
    ],
  });
  terminal.show();
  return new Promise((resolve) => {
    const subscription = vscode.window.onDidCloseTerminal((closed) => {
      if (closed !== terminal) return;
      subscription.dispose();
      resolve(closed.exitStatus?.code);
    });
  });
}

const INSTALL_WITH_PATH = 'Install';
const INSTALL_WITHOUT_PATH = 'Install without changing PATH';

export async function installCli(): Promise<boolean> {
  const origin = getCloudWebOrigin();
  const release = await cliReleaseState(origin);
  if (release.state === 'unpublished') {
    void vscode.window.showInformationMessage(
      `${PRODUCT_NAMES.code}: No signed AGI CLI release is published yet, so there is nothing to install. Set agiWorkforce.cliPath to an AGI CLI you built from source.`,
    );
    return false;
  }
  if (release.state === 'unreachable') {
    void vscode.window.showErrorMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: Could not reach ${new URL(origin).host} to find the AGI CLI release. Check the connection, then try again.`,
      ),
    );
    return false;
  }
  if (process.platform === 'win32') {
    const choice = await vscode.window.showInformationMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: The AGI CLI installer runs in Git Bash or WSL. Run this there, then reload VS Code: ${installCommandFor(release.version, true)}`,
      ),
      'Copy command',
    );
    if (choice === 'Copy command') {
      await vscode.env.clipboard.writeText(installCommandFor(release.version, true));
    }
    return false;
  }
  const choice = await vscode.window.showInformationMessage(
    `Install AGI CLI ${release.version}?`,
    {
      modal: true,
      detail: `This downloads the signed ${release.version} release from agiworkforce.com, checks its signature, and puts agi in ${INSTALL_DIRECTORY}. It also adds ${INSTALL_DIRECTORY} to PATH in your shell profile, unless you choose to leave PATH alone. You can remove it later by deleting that folder and the line.`,
    },
    INSTALL_WITH_PATH,
    INSTALL_WITHOUT_PATH,
  );
  if (choice !== INSTALL_WITH_PATH && choice !== INSTALL_WITHOUT_PATH) return false;
  const exitCode = await runInstallerInTerminal(
    installCommandFor(release.version, choice === INSTALL_WITH_PATH),
  );
  if (exitCode !== 0) {
    void vscode.window.showErrorMessage(
      `${PRODUCT_NAMES.code}: The AGI CLI installer did not finish. Its terminal output says why.`,
    );
    return false;
  }
  return true;
}
